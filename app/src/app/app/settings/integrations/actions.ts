'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { disconnectAccount, listCalendars } from '@/lib/calendars'
import { accountsOf, saveCalendarChoices } from '@/lib/calendars/accounts'
import { PROVIDER_NAMES, readChoice } from '@/lib/calendars/names'
import { INTEGRATIONS_PATH } from '@/lib/settings-paths'
import { requireWorkspace } from '@/lib/workspace'
import { disconnectZoom } from '@/lib/zoom/server'

export type IntegrationState = { ok?: boolean; message?: string }

/** Which calendars block bookings, and the owned calendar bookings go into by default. Only your own accounts. */
export async function saveCalendars(_prev: IntegrationState, formData: FormData): Promise<IntegrationState> {
  const { user } = await requireWorkspace()
  const accounts = await accountsOf(user.id)
  if (!accounts.length) return { message: 'Connect a calendar first.' }
  // Only the accounts whose calendars were on the page. The others keep what was chosen for them.
  const shown = new Set(formData.getAll('shown').map(String))
  const ticked = formData.getAll('busy').map(String).flatMap((v) => readChoice(v) ?? [])
  const destination = readChoice(String(formData.get('destination') ?? ''))
  const busy = new Map<string, string[]>()
  let owned = false
  for (const account of accounts.filter((a) => a.status === 'active' && shown.has(a.id))) {
    let calendars: Awaited<ReturnType<typeof listCalendars>>
    try {
      calendars = await listCalendars(account)
    } catch {
      return { message: `We couldn’t reach ${PROVIDER_NAMES[account.provider]}. Try again, or reconnect.` }
    }
    const known = new Set(calendars.map((c) => c.id))
    busy.set(account.id, ticked.filter((t) => t.accountId === account.id && known.has(t.calendarId)).map((t) => t.calendarId))
    if (destination?.accountId === account.id) owned = calendars.some((c) => c.id === destination.calendarId && c.owned)
  }
  if (![...busy.values()].some((ids) => ids.length) && !accounts.some((a) => !busy.has(a.id) && a.busyCalendarIds.length)) return { message: 'Choose at least one calendar to check for conflicts.' }
  // The one chosen now can stay, even if its account can't be loaded just now.
  const kept = accounts.some((a) => a.id === destination?.accountId && !busy.has(a.id) && a.destinationCalendarId === destination.calendarId)
  if (!destination || !(owned || kept)) return { message: 'Choose a calendar you own for new bookings.' }
  await saveCalendarChoices(user.id, busy, destination)
  revalidatePath('/app/availability')
  revalidatePath(INTEGRATIONS_PATH)
  return { ok: true, message: 'Calendar settings saved.' }
}

/** Disconnects one of your own calendar accounts. */
export async function disconnectCalendar(accountId: string) {
  const { user } = await requireWorkspace()
  const account = (await accountsOf(user.id)).find((a) => a.id === accountId)
  if (account) await disconnectAccount(account)
  revalidatePath('/app/availability')
  revalidatePath(INTEGRATIONS_PATH)
  redirect(`${INTEGRATIONS_PATH}?calendar=disconnected`)
}

/** Disconnects the person's Zoom account. Existing bookings keep the links already sent. */
export async function disconnectZoomAction() {
  const { user } = await requireWorkspace()
  await disconnectZoom(user.id)
  revalidatePath('/app/availability')
  revalidatePath(INTEGRATIONS_PATH)
  redirect(`${INTEGRATIONS_PATH}?zoom=disconnected`)
}
