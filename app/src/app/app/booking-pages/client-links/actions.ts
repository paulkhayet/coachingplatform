'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { and, eq } from 'drizzle-orm'
import { z } from 'zod'
import { adminDb } from '@/db/server'
import { clientLinks } from '@/db/schema'
import { upgradeMessage } from '@/lib/billing/plans'
import { workspacePlan } from '@/lib/billing/server'
import { changeClientLink, clientLink, isOver, makeClientLink, sendClientLink, type ClientLink } from '@/lib/booking/client-links'
import { justOne } from '@/lib/booking/hosting'
import { clientLinkPage } from '@/lib/booking/server'
import { MAX_SESSIONS } from '@/lib/booking/sessions-left'
import { MAX_LOOKAHEAD_DAYS } from '@/lib/booking/when'
import { allow } from '@/lib/rate-limit'
import { canAssignHosts } from '@/lib/roles'
import { fieldErrors, type FieldErrors } from '@/lib/validation'
import { requireWorkspace, type Workspace } from '@/lib/workspace'
import { zonedTime } from '@/lib/zoned-time'
import { planErrors, read, readHosts, settings, type BookingPageState } from '../save'
import { coachOptions } from '../hosts'
import { canRunLink } from './access'

// Private links for one client (D-137), each with settings of its own (D-138). Only the server can write them, so each of
// these checks who's asking first.

const PATH = '/app/booking-pages/client-links'

export interface ClientLinkState {
  ok?: boolean
  message?: string
}

const COUNT = `Use a whole number from 1 to ${MAX_SESSIONS}, or no limit`
const linkSchema = z.object({
  clientName: z.string().trim().min(1, 'Enter their name').max(120, 'Keep the name under 120 characters'),
  clientEmail: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address')),
  sessions: z.string().trim().min(1, COUNT).transform(Number).pipe(z.number(COUNT).int(COUNT).min(1, COUNT).max(MAX_SESSIONS, COUNT)).nullable(),
  until: z.union([z.literal('').transform(() => null), z.iso.date()], 'Choose a day'),
})

/** Midnight after a day like "2027-03-31", where the business is. */
function endOf(day: string, timeZone: string) {
  const [y, m, d] = day.split('-').map(Number)
  return zonedTime(y, m, d + 1, 0, timeZone)
}

/** Reads the whole form: who it's for, how much they can book, and the settings it shares with event types. */
async function readForm(workspace: Workspace, formData: FormData, before?: ClientLink) {
  const { business, membership } = workspace
  // The form has none of these, because one client books it and only their link opens it.
  formData.set('slug', 'client-link')
  for (const name of ['groupEvent', 'listed', 'active']) formData.delete(name)
  const page = read(formData)
  const hosts = await readHosts(formData, canAssignHosts(membership.role) ? { options: await coachOptions(business.id) } : null, { guestsChoose: false })
  const text = (name: string) => String(formData.get(name) ?? '')
  const who = linkSchema.safeParse({ clientName: text('clientName'), clientEmail: text('clientEmail'), sessions: formData.get('noLimit') === 'on' ? null : text('sessions'), until: text('until') })

  const errors: FieldErrors = { ...(who.success ? {} : fieldErrors(who.error)), ...page.errors }
  if (hosts.error) errors.host = hosts.error
  if (page.data && page.data.windowDays > MAX_LOOKAHEAD_DAYS) errors.windowDays = `Use at most ${MAX_LOOKAHEAD_DAYS} days`
  const until = who.data?.until ? endOf(who.data.until, business.timezone) : null
  // A day that has passed since is only a problem if they've just chosen it.
  if (until && until <= new Date() && until.getTime() !== before?.page.bookableUntil?.getTime()) errors.until = 'Choose today or a later day'
  if (page.data) Object.assign(errors, (await planErrors(workspace, page.data, before?.page.id, hosts.host)).errors)
  if (!who.success || !page.data || Object.keys(errors).length) return { wrong: { errors, values: { ...page.values, ...hosts.values } } }

  const { slug: _slug, places: _places, unlisted: _unlisted, ...rest } = settings(page.data, before?.page.emails)
  return { details: { guestName: who.data.clientName, guestEmail: who.data.clientEmail, sessions: who.data.sessions, settings: { ...rest, bookableUntil: until } }, host: hosts.host }
}

const busy = 'You’ve made or sent a lot of client links today. Please try again tomorrow.'

export async function createClientLink(_prev: BookingPageState, formData: FormData): Promise<BookingPageState> {
  const workspace = await requireWorkspace()
  const { user, business, membership } = workspace
  const { limits, personal } = await workspacePlan(business.id)
  if (!limits.clientLinks) return { message: upgradeMessage('clientLinks', personal) }
  const { wrong, details, host } = await readForm(workspace, formData)
  if (wrong) return wrong
  if (!(await allow('clientLinksPerPerson', user.id))) return { message: busy }

  const id = await makeClientLink(business.id, user.id, { ...details, host: host ?? justOne(membership.id) })
  const link = formData.get('send') === 'on' ? await clientLink(id) : null
  const sent = link && await sendClientLink(link, user)
  revalidatePath(PATH)
  redirect(`${PATH}?made=${id}${link ? `&email=${sent ? 'sent' : 'failed'}` : ''}`)
}

const gone = { message: 'You can’t change this link any more. Refresh the page.' }

/** A link the signed-in person can change, or null. */
async function mine(id: string) {
  const workspace = await requireWorkspace()
  const link = z.uuid().safeParse(id).success ? await clientLink(id) : null
  return link && !link.oneOff && link.businessId === workspace.business.id && canRunLink(workspace.membership, link) ? { ...workspace, link } : null
}

/** Fewer sessions than they've booked is fine: those stay, and there are none left. */
export async function updateClientLink(id: string, _prev: BookingPageState, formData: FormData): Promise<BookingPageState> {
  const found = await mine(id)
  if (!found) return gone
  const { wrong, details, host } = await readForm(found, formData, found.link)
  if (wrong) return wrong
  const own = found.link.page.hostMembershipId === found.membership.id ? justOne(found.membership.id) : undefined
  await changeClientLink(found.link, { ...details, host: host ?? own })
  revalidatePath(PATH, 'layout')
  redirect(`${PATH}/${id}?saved=1`)
}

export async function emailClientLink(id: string): Promise<ClientLinkState> {
  const found = await mine(id)
  if (!found) return gone
  const { link, user } = found
  if (link.endedAt || link.left === 0 || isOver(link) || !(await clientLinkPage(link))) return { message: 'This link can’t book anything right now, so we didn’t send it.' }
  if (!(await allow('clientLinksPerPerson', user.id))) return { message: busy }
  return (await sendClientLink(link, user)) ? { ok: true, message: `Sent to ${link.guestEmail}` } : { message: 'We couldn’t send the email. Copy the link and send it yourself.' }
}

const setEnded = async (link: ClientLink, endedAt: Date | null) => {
  await adminDb().update(clientLinks).set({ endedAt }).where(and(eq(clientLinks.id, link.id), eq(clientLinks.businessId, link.businessId)))
  revalidatePath(PATH, 'layout')
  return { ok: true }
}

/** Stops new bookings with it. The ones already made carry on, and they can still move or cancel them. */
export async function turnOffClientLink(id: string): Promise<ClientLinkState> {
  const found = await mine(id)
  return found ? setEnded(found.link, new Date()) : gone
}

export async function turnOnClientLink(id: string): Promise<ClientLinkState> {
  const found = await mine(id)
  if (!found) return gone
  const { limits, personal } = await workspacePlan(found.business.id)
  return limits.clientLinks ? setEnded(found.link, null) : { message: upgradeMessage('clientLinks', personal) }
}
