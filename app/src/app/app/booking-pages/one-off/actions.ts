'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { and, eq } from 'drizzle-orm'
import { z } from 'zod'
import { adminDb } from '@/db/server'
import { clientLinks } from '@/db/schema'
import { upgradeMessage } from '@/lib/billing/plans'
import { workspacePlan } from '@/lib/billing/server'
import { changeClientLink, clientLink, makeClientLink, type ClientLink } from '@/lib/booking/client-links'
import { justOne } from '@/lib/booking/hosting'
import { lengthOptions } from '@/lib/booking/lengths'
import { readOpenTimes } from '@/lib/booking/open-times'
import { MAX_LOOKAHEAD_DAYS } from '@/lib/booking/when'
import { allow } from '@/lib/rate-limit'
import { canAssignHosts } from '@/lib/roles'
import type { FieldErrors } from '@/lib/validation'
import { requireWorkspace, type Workspace } from '@/lib/workspace'
import { canRunLink } from '../client-links/access'
import { coachOptions } from '../hosts'
import { planErrors, read, readHosts, settings, type BookingPageState } from '../save'
import { myZone } from './zone'

// One-off meetings (D-167): a link anyone can book, once, with settings of its own. They're client links with nobody's name
// on them. Only the server can write them, so each of these checks who's asking first.

const PATH = '/app/booking-pages/one-off'

export interface OneOffState { ok?: boolean; message?: string }

/** Reads the whole form. */
async function readForm(workspace: Workspace, formData: FormData, before?: ClientLink) {
  const { business, membership, user } = workspace
  // The form has none of these: one person books it, and only its link opens it.
  formData.set('slug', 'one-off')
  for (const name of ['groupEvent', 'listed', 'active', 'hours', 'maxPerDay', 'maxPerWeek', 'maxPerMonth']) formData.delete(name)
  const page = read(formData)
  const hosts = await readHosts(formData, canAssignHosts(membership.role) ? { options: await coachOptions(business.id) } : null, { guestsChoose: false })
  const errors: FieldErrors = { ...page.errors, ...(hosts.error ? { host: hosts.error } : {}) }
  const sent = String(formData.get('openTimes') ?? '')
  let typed: unknown = null
  try {
    typed = sent && JSON.parse(sent)
  } catch {
    // Then there are none, and it says so.
  }
  const shortest = page.data ? Math.min(...lengthOptions(page.data).map((o) => o.minutes)) : 5
  const picked = formData.get('whenMode') === 'usual' ? null : readOpenTimes(typed, { timeZone: await myZone(user.id, business.timezone), shortest, now: new Date() })
  if (picked?.error) errors.openTimes = picked.error
  if (page.data && page.data.windowDays > MAX_LOOKAHEAD_DAYS) errors.windowDays = `Use at most ${MAX_LOOKAHEAD_DAYS} days`
  if (page.data) Object.assign(errors, (await planErrors(workspace, page.data, before?.page.id, hosts.host)).errors)
  if (!page.data || Object.keys(errors).length) return { wrong: { errors, values: { ...page.values, ...hosts.values } } }

  const { slug: _slug, places: _places, unlisted: _unlisted, ...rest } = settings(page.data, before?.page.emails)
  return { details: { oneOff: true, guestName: null, guestEmail: null, sessions: 1, settings: { ...rest, openTimes: picked?.times ?? null } }, host: hosts.host }
}

export async function createOneOff(_prev: BookingPageState, formData: FormData): Promise<BookingPageState> {
  const workspace = await requireWorkspace()
  const { user, business, membership } = workspace
  const { limits, personal } = await workspacePlan(business.id)
  if (!limits.oneOffs) return { message: upgradeMessage('oneOffs', personal) }
  const { wrong, details, host } = await readForm(workspace, formData)
  if (wrong) return wrong
  if (!(await allow('oneOffsPerPerson', user.id))) return { message: 'You’ve made a lot of one-off links today. Please try again tomorrow.' }
  const id = await makeClientLink(business.id, user.id, { ...details, host: host ?? justOne(membership.id) })
  revalidatePath(PATH)
  redirect(`${PATH}?made=${id}`)
}

const gone = { message: 'You can’t change this link any more. Refresh the page.' }

/** A one-off the signed-in person can change, or null. */
async function mine(id: string) {
  const workspace = await requireWorkspace()
  const link = z.uuid().safeParse(id).success ? await clientLink(id) : null
  return link?.oneOff && link.businessId === workspace.business.id && canRunLink(workspace.membership, link) ? { ...workspace, link } : null
}

export async function updateOneOff(id: string, _prev: BookingPageState, formData: FormData): Promise<BookingPageState> {
  const found = await mine(id)
  if (!found) return gone
  const { wrong, details, host } = await readForm(found, formData, found.link)
  if (wrong) return wrong
  const own = found.link.page.hostMembershipId === found.membership.id ? justOne(found.membership.id) : undefined
  await changeClientLink(found.link, { ...details, host: host ?? own })
  revalidatePath(PATH, 'layout')
  redirect(`${PATH}/${id}?saved=1`)
}

/** Stops it being booked, or lets it be again. What's booked with it stays. */
export async function turnOneOff(id: string, on: boolean): Promise<OneOffState> {
  const found = await mine(id)
  if (!found) return gone
  const { limits, personal } = await workspacePlan(found.business.id)
  if (on && !limits.oneOffs) return { message: upgradeMessage('oneOffs', personal) }
  await adminDb().update(clientLinks).set({ endedAt: on ? null : new Date() }).where(and(eq(clientLinks.id, found.link.id), eq(clientLinks.businessId, found.business.id)))
  revalidatePath(PATH, 'layout')
  return { ok: true }
}
