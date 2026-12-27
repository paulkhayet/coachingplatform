import 'server-only'
import { and, desc, eq, gt, inArray, sql } from 'drizzle-orm'
import { adminDb, type AdminDb } from '@/db/server'
import { bookingPages, bookings, businesses, clientLinks } from '@/db/schema'
import { workspacePlan } from '@/lib/billing/server'
import { businessLogoUrl } from '@/lib/business-logo'
import { sendEmail } from '@/lib/email/server'
import { siteUrl } from '@/lib/env'
import { clientLinkEmail } from './emails'
import { deriveKey, manageToken, verifyManageToken } from './policy'
import type { SessionsLeft } from './sessions-left'
import { MAX_LOOKAHEAD_DAYS } from './when'

// Client links (D-137): a private link for one person, good for a set number of sessions of one event type. Whoever has
// the link can use it, like the link in a booking's email. How many sessions are used is always counted from the bookings
// made with it, so cancelling one gives it back and moving one changes nothing.

type Exec = AdminDb | Parameters<Parameters<AdminDb['transaction']>[0]>[0]
export type BookingPage = typeof bookingPages.$inferSelect

/** A key of its own, so the link for a booking can't be used as one of these, or the other way round. */
function key() {
  const master = process.env.GOOGLE_TOKEN_ENCRYPTION_KEY
  return master ? deriveKey(master, 'client links') : null
}

export function clientLinkUrl(id: string) {
  const k = key()
  return k ? `${siteUrl}/c/${manageToken(id, k)}` : undefined
}

export function clientLinkIdFromToken(token: string) {
  const k = key()
  return k ? verifyManageToken(token, k) : null
}

/**
 * An event type as someone with a client link books it. The host has agreed to these sessions already, so there's nothing
 * to pay or approve, and they can book as far ahead as we go. Notice, buffers and the daily limit still protect the host.
 */
export const clientRules = (page: BookingPage, link: { minutes: number | null }): BookingPage => ({
  ...page, durationMinutes: link.minutes ?? page.durationMinutes, priceCents: null, lengths: [], needsApproval: false, windowDays: MAX_LOOKAHEAD_DAYS,
})

const COLUMNS = {
  id: clientLinks.id, businessId: clientLinks.businessId, pageId: clientLinks.bookingPageId, guestName: clientLinks.guestName, guestEmail: clientLinks.guestEmail,
  total: clientLinks.sessions, minutes: clientLinks.minutes, createdBy: clientLinks.createdBy, createdAt: clientLinks.createdAt, endedAt: clientLinks.endedAt,
  title: bookingPages.title, pageSlug: bookingPages.slug, pageActive: bookingPages.active, places: bookingPages.places, pageMinutes: bookingPages.durationMinutes,
  businessName: businesses.name, businessSlug: businesses.slug, logoPath: businesses.logoPath, brandColor: businesses.brandColor,
}

const find = (db: Exec = adminDb()) => db.select(COLUMNS).from(clientLinks)
  .innerJoin(bookingPages, eq(bookingPages.id, clientLinks.bookingPageId)).innerJoin(businesses, eq(businesses.id, clientLinks.businessId)).$dynamic()

type Found = Awaited<ReturnType<typeof find>>[number]
export type ClientLink = Found & SessionsLeft & { /** How many are booked, or have been. */ used: number }

/** How many sessions each link has used. */
async function usedOn(ids: string[], db: Exec = adminDb()) {
  if (!ids.length) return new Map<string | null, number>()
  const rows = await db.select({ id: bookings.clientLinkId, n: sql<number>`count(*)::int` }).from(bookings)
    .where(and(inArray(bookings.clientLinkId, ids), eq(bookings.status, 'confirmed'))).groupBy(bookings.clientLinkId)
  return new Map(rows.map((r) => [r.id, r.n]))
}

async function withLeft(found: Found[]): Promise<ClientLink[]> {
  const used = await usedOn(found.map((l) => l.id))
  // A host can lower the number to below what's booked.
  return found.map((l) => ({ ...l, used: used.get(l.id) ?? 0, left: Math.max(0, l.total - (used.get(l.id) ?? 0)) }))
}

export async function clientLink(id: string): Promise<ClientLink | null> {
  const [link] = await withLeft(await find().where(eq(clientLinks.id, id)).limit(1))
  return link ?? null
}

/** A business's links, newest first. `pages` are the event types whose links to show. */
export async function clientLinksFor(businessId: string, pages: string[]): Promise<ClientLink[]> {
  if (!pages.length) return []
  return withLeft(await find().where(and(eq(clientLinks.businessId, businessId), inArray(clientLinks.bookingPageId, pages))).orderBy(desc(clientLinks.createdAt)))
}

/** What someone has booked with their link and is still to come, soonest first. */
export const comingUpOn = (id: string, now = new Date()) => adminDb()
  .select({ id: bookings.id, start: bookings.startsAt, end: bookings.endsAt, timezone: bookings.guestTimezone }).from(bookings)
  .where(and(eq(bookings.clientLinkId, id), eq(bookings.status, 'confirmed'), gt(bookings.endsAt, now))).orderBy(bookings.startsAt)

/** The phone number they last gave, so they only type it once. */
export async function lastPhone(id: string) {
  const [last] = await adminDb().select({ phone: bookings.guestPhone }).from(bookings).where(and(eq(bookings.clientLinkId, id), sql`${bookings.guestPhone} is not null`)).orderBy(desc(bookings.createdAt)).limit(1)
  return last?.phone ?? undefined
}

/** Every session on the link is booked, or it has been turned off. */
export class NoSessionsLeft extends Error {}

/**
 * Runs `save` if the link has a session left, and throws NoSessionsLeft if not. Locking the link first makes bookings
 * with it go one at a time, so its last session can't be used twice.
 */
export async function takeSession<T>(id: string, db: Exec, save: (db: Exec) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    const [link] = await tx.select({ sessions: clientLinks.sessions, endedAt: clientLinks.endedAt }).from(clientLinks).where(eq(clientLinks.id, id)).for('no key update')
    const used = (await usedOn([id], tx)).get(id) ?? 0
    if (!link || link.endedAt || used >= link.sessions) throw new NoSessionsLeft()
    return save(tx)
  })
}

/** Emails someone their link. `from` is whoever on the host's side asked for it, and gets the replies. */
export async function sendClientLink(link: ClientLink, from: { fullName: string; email: string }): Promise<boolean> {
  const url = clientLinkUrl(link.id)
  if (!url) return false
  const { limits } = await workspacePlan(link.businessId)
  return sendEmail(link.guestEmail, clientLinkEmail({
    guestName: link.guestName, hostName: from.fullName, businessName: link.businessName, title: link.title, minutes: link.minutes ?? link.pageMinutes, sessions: { left: link.left, total: link.total }, url,
    logoUrl: businessLogoUrl(link.logoPath), color: limits.brandColor ? link.brandColor : null, hideBranding: limits.hideBranding,
  }), { replyTo: from.email, idempotencyKey: `client-link:${link.id}:${Date.now()}` })
}
