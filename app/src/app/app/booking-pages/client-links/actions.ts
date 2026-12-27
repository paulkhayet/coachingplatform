'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { and, eq } from 'drizzle-orm'
import { z } from 'zod'
import { adminDb } from '@/db/server'
import { clientLinks } from '@/db/schema'
import { upgradeMessage } from '@/lib/billing/plans'
import { workspacePlan } from '@/lib/billing/server'
import { clientLink, sendClientLink } from '@/lib/booking/client-links'
import { MAX_SESSIONS } from '@/lib/booking/sessions-left'
import { allow } from '@/lib/rate-limit'
import { fieldErrors, type FieldErrors } from '@/lib/validation'
import { requireWorkspace } from '@/lib/workspace'
import { canBeLinked, clientLinkTypes } from './access'

// Links with a set number of sessions for one client (D-137). Only the server can read or write them, so each of these
// checks who's asking first.

const PATH = '/app/booking-pages/client-links'

export interface ClientLinkState {
  ok?: boolean
  errors?: FieldErrors
  message?: string
  values?: Record<string, string>
}

const COUNT = `Use a whole number from 1 to ${MAX_SESSIONS}`
const sessionsSchema = z.coerce.number(COUNT).int(COUNT).min(1, COUNT).max(MAX_SESSIONS, COUNT)
const linkSchema = z.object({
  name: z.string().trim().min(1, 'Enter their name').max(120, 'Keep the name under 120 characters'),
  email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address')),
  sessions: sessionsSchema,
})

const busy = 'You’ve made or sent a lot of client links today. Please try again tomorrow.'

export async function createClientLink(_prev: ClientLinkState, formData: FormData): Promise<ClientLinkState> {
  const { user, business, membership } = await requireWorkspace()
  const values = Object.fromEntries(['type', 'minutes', 'name', 'email', 'sessions', 'send'].map((k) => [k, String(formData.get(k) ?? '')]))
  const { limits, personal } = await workspacePlan(business.id)
  if (!limits.clientLinks) return { message: upgradeMessage('clientLinks', personal), values }

  const type = (await clientLinkTypes(business.id, membership)).find((t) => t.id === values.type && canBeLinked(t))
  const parsed = linkSchema.safeParse(values)
  const errors: FieldErrors = parsed.success ? {} : fieldErrors(parsed.error)
  if (!type) errors.type = 'Choose an event type that’s on'
  // With one length, the link follows the event type if that changes.
  const minutes = type && type.lengths.length > 1 ? type.lengths.find((m) => String(m) === values.minutes) : null
  if (minutes === undefined) errors.minutes = 'Choose a length'
  if (!parsed.success || !type || minutes === undefined || Object.keys(errors).length) return { errors, values }
  if (!(await allow('clientLinksPerPerson', user.id))) return { message: busy, values }

  const [made] = await adminDb().insert(clientLinks)
    .values({ businessId: business.id, bookingPageId: type.id, guestName: parsed.data.name, guestEmail: parsed.data.email, sessions: parsed.data.sessions, minutes, createdBy: user.id })
    .returning({ id: clientLinks.id })
  const link = values.send === 'on' ? await clientLink(made.id) : null
  const sent = link && await sendClientLink(link, user)
  revalidatePath(PATH)
  redirect(`${PATH}?made=${made.id}${link ? `&email=${sent ? 'sent' : 'failed'}` : ''}`)
}

const gone: ClientLinkState = { message: 'You can’t change this link any more. Refresh the page.' }

/** A link the signed-in person can change, or null. */
async function mine(id: string) {
  const { user, business, membership } = await requireWorkspace()
  const link = z.uuid().safeParse(id).success ? await clientLink(id) : null
  if (!link || link.businessId !== business.id) return null
  const type = (await clientLinkTypes(business.id, membership)).find((t) => t.id === link.pageId)
  return type ? { user, business, link, type } : null
}

const change = (link: { id: string; businessId: string }, set: Partial<typeof clientLinks.$inferInsert>) =>
  adminDb().update(clientLinks).set(set).where(and(eq(clientLinks.id, link.id), eq(clientLinks.businessId, link.businessId)))

/** How many sessions it's good for in all. Fewer than they've booked is fine: those stay, and there are none left. */
export async function changeSessions(id: string, _prev: ClientLinkState, formData: FormData): Promise<ClientLinkState> {
  const found = await mine(id)
  if (!found) return gone
  const typed = String(formData.get('sessions') ?? '')
  const sessions = sessionsSchema.safeParse(typed)
  if (!sessions.success) return { errors: { sessions: COUNT }, values: { sessions: typed } }
  await change(found.link, { sessions: sessions.data })
  revalidatePath(PATH)
  return { ok: true }
}

export async function emailClientLink(id: string): Promise<ClientLinkState> {
  const found = await mine(id)
  if (!found) return gone
  const { link, type, user } = found
  if (link.endedAt || !link.left || !canBeLinked(type)) return { message: 'This link can’t book anything right now, so we didn’t send it.' }
  if (!(await allow('clientLinksPerPerson', user.id))) return { message: busy }
  return (await sendClientLink(link, user)) ? { ok: true, message: `Sent to ${link.guestEmail}` } : { message: 'We couldn’t send the email. Copy the link and send it yourself.' }
}

/** Stops new bookings with it. The ones already made carry on, and they can still move or cancel them. */
export async function turnOffClientLink(id: string): Promise<ClientLinkState> {
  const found = await mine(id)
  if (!found) return gone
  await change(found.link, { endedAt: new Date() })
  revalidatePath(PATH)
  return { ok: true }
}

export async function turnOnClientLink(id: string): Promise<ClientLinkState> {
  const found = await mine(id)
  if (!found) return gone
  const { limits, personal } = await workspacePlan(found.business.id)
  if (!limits.clientLinks) return { message: upgradeMessage('clientLinks', personal) }
  await change(found.link, { endedAt: null })
  revalidatePath(PATH)
  return { ok: true }
}
