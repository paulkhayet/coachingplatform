import 'server-only'
import { randomUUID } from 'node:crypto'
import { and, desc, eq, gt, inArray, or, sql } from 'drizzle-orm'
import { adminDb, type AdminDb } from '@/db/server'
import { bookingPageHosts, bookingPages, bookings, businesses, clientLinks, profiles } from '@/db/schema'
import { workspacePlan } from '@/lib/billing/server'
import { sendEmail } from '@/lib/email/server'
import { siteUrl } from '@/lib/env'
import { senderMark } from '@/lib/sender-mark'
import { clientLinkEmail } from './emails'
import { holding } from './holds'
import type { ChosenHosts } from './hosting'
import { lengthOptions, lengthText, priceText } from './lengths'
import { deriveKey, manageToken, verifyManageToken } from './policy'
import { lastDayText, type SessionsLeft } from './sessions-left'

// Client links (D-137): a private link one person books their sessions with, as many as the host agreed to. Whoever has
// the link can use it, like the link in a booking's email. How many sessions are used is always counted from the bookings
// made with it, so cancelling one gives it back and moving one changes nothing. What they book, and by which rules, is the
// link's own row in `booking_pages` (D-138), so everything an event type can do, a link can too.

export type Exec = AdminDb | Parameters<Parameters<AdminDb['transaction']>[0]>[0]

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

const COLUMNS = {
  id: clientLinks.id, oneOff: clientLinks.oneOff, businessId: clientLinks.businessId, guestName: clientLinks.guestName, guestEmail: clientLinks.guestEmail,
  total: clientLinks.sessions, createdAt: clientLinks.createdAt, endedAt: clientLinks.endedAt, page: bookingPages, title: bookingPages.title,
  businessName: businesses.name, businessSlug: businesses.slug, timezone: businesses.timezone, kind: businesses.kind, logoPath: businesses.logoPath, photoPath: profiles.avatarPath, brandColor: businesses.brandColor,
}

const find = (db: Exec = adminDb()) => db.select(COLUMNS).from(clientLinks)
  .innerJoin(bookingPages, eq(bookingPages.id, clientLinks.bookingPageId)).innerJoin(businesses, eq(businesses.id, clientLinks.businessId))
  .leftJoin(profiles, and(eq(businesses.kind, 'personal'), eq(profiles.id, businesses.createdBy))).$dynamic()

type Found = Awaited<ReturnType<typeof find>>[number]
export type ClientLink = Omit<Found, 'guestName' | 'guestEmail'> & { /** Blank for a one-off, which is for whoever opens it (D-167). */ guestName: string; guestEmail: string } & SessionsLeft & { /** How many are booked, or have been. */ used: number }

/** How many sessions each link has used, counting ones that are held while they pay or the host decides. */
async function usedOn(ids: string[], db: Exec = adminDb()) {
  if (!ids.length) return new Map<string | null, number>()
  const rows = await db.select({ id: bookings.clientLinkId, n: sql<number>`count(*)::int` }).from(bookings)
    .where(and(inArray(bookings.clientLinkId, ids), holding(new Date()))).groupBy(bookings.clientLinkId)
  return new Map(rows.map((r) => [r.id, r.n]))
}

async function withLeft(found: Found[]): Promise<ClientLink[]> {
  const used = await usedOn(found.map((l) => l.id))
  // A host can lower the number to below what's booked.
  return found.map((l) => ({ ...l, guestName: l.guestName ?? '', guestEmail: l.guestEmail ?? '', used: used.get(l.id) ?? 0, left: l.total === null ? null : Math.max(0, l.total - (used.get(l.id) ?? 0)) }))
}

export async function clientLink(id: string): Promise<ClientLink | null> {
  const [link] = await withLeft(await find().where(eq(clientLinks.id, id)).limit(1))
  return link ?? null
}

/** A business's links, newest first. `host` leaves out the ones someone else runs. One-offs (D-167) are apart from the ones for a client. */
export const clientLinksFor = async (businessId: string, host?: string, oneOff = false): Promise<ClientLink[]> =>
  withLeft(await find().where(and(eq(clientLinks.businessId, businessId), eq(clientLinks.oneOff, oneOff), host ? eq(bookingPages.hostMembershipId, host) : undefined)).orderBy(desc(clientLinks.createdAt)))

/** Its last day has passed (D-138). */
export const isOver = (link: Pick<ClientLink, 'page'>, now = new Date()) => link.page.bookableUntil !== null && link.page.bookableUntil <= now

/** A link's last day, like "March 31, 2027", or null if it hasn't got one. What's kept is the moment after it. */
export const lastDayOf = (link: Pick<ClientLink, 'page' | 'timezone'>) => link.page.bookableUntil && lastDayText(link.page.bookableUntil, link.timezone)

/**
 * What's on their link and still to come, soonest first: what's booked, what the host hasn't answered yet, and times
 * held while they pay.
 */
export const comingUpOn = (id: string, now = new Date()) => adminDb()
  .select({ id: bookings.id, start: bookings.startsAt, end: bookings.endsAt, timezone: bookings.guestTimezone, status: bookings.status, needsApproval: bookings.needsApproval, holdExpiresAt: bookings.holdExpiresAt }).from(bookings)
  .where(and(eq(bookings.clientLinkId, id), holding(now), gt(bookings.endsAt, now))).orderBy(bookings.startsAt)

/** What each one-off has booked (D-167): for each link, its booking that's on, asked for or being paid for. */
export async function bookedWith(ids: string[], now = new Date()) {
  if (!ids.length) return new Map<string, { id: string; guest: string; start: Date; status: string }>()
  const rows = await adminDb().select({ link: bookings.clientLinkId, id: bookings.id, guest: bookings.guestName, start: bookings.startsAt, status: bookings.status }).from(bookings)
    .where(and(inArray(bookings.clientLinkId, ids), holding(now)))
  return new Map(rows.map(({ link, ...b }) => [link!, b]))
}

/** The phone number they last gave, so they only type it once. */
export async function lastPhone(id: string) {
  const [last] = await adminDb().select({ phone: bookings.guestPhone }).from(bookings).where(and(eq(bookings.clientLinkId, id), sql`${bookings.guestPhone} is not null`)).orderBy(desc(bookings.createdAt)).limit(1)
  return last?.phone ?? undefined
}

/** Everything a host decides about a link (D-138). */
export interface ClientLinkDetails {
  /** Anyone can book it, once, so it has nobody's name on it (D-167). */
  oneOff?: boolean
  guestName: string | null
  guestEmail: string | null
  /** Null for no limit. */
  sessions: number | null
  /** What an event type has too. */
  settings: Omit<typeof bookingPages.$inferInsert, 'id' | 'businessId' | 'slug' | 'hostMembershipId' | 'needsEveryone' | 'guestPicks' | 'active' | 'unlisted' | 'forClientLink' | 'places' | 'archivedAt' | 'createdAt' | 'updatedAt'>
  host: Omit<ChosenHosts, 'guestPicks'>
}

export const saveHosts = (db: Exec, bookingPageId: string, businessId: string, people: ChosenHosts['people']) =>
  people.length ? db.insert(bookingPageHosts).values(people.map(({ id: membershipId, ...own }) => ({ ...own, bookingPageId, membershipId, businessId }))) : undefined

/** Makes a link and its settings together. The caller checks who's asking, here and in changeClientLink. */
export async function makeClientLink(businessId: string, createdBy: string | null, { settings, host, ...who }: ClientLinkDetails, db: Exec = adminDb()): Promise<string> {
  return db.transaction(async (tx) => {
    const [page] = await tx.insert(bookingPages).values({
      ...settings, businessId, hostMembershipId: host.id, needsEveryone: host.everyone, active: true, unlisted: true, forClientLink: true,
      // Never seen: only the link itself opens it.
      slug: `${who.oneOff ? 'meeting' : 'client'}-${randomUUID().replaceAll('-', '')}`,
    }).returning({ id: bookingPages.id })
    await saveHosts(tx, page.id, businessId, host.people)
    const [link] = await tx.insert(clientLinks).values({ ...who, businessId, bookingPageId: page.id, createdBy }).returning({ id: clientLinks.id })
    return link.id
  })
}

/** Saves changes to a link. What's booked stays as it is. Without `host`, that does too. */
export async function changeClientLink(link: Pick<ClientLink, 'id' | 'businessId' | 'page'>, { settings, host, ...who }: Omit<ClientLinkDetails, 'host'> & Partial<Pick<ClientLinkDetails, 'host'>>) {
  await adminDb().transaction(async (tx) => {
    await tx.update(bookingPages).set({
      ...settings, updatedAt: new Date(),
      // It goes off when its host leaves, so choosing another brings it back.
      ...(host ? { hostMembershipId: host.id, needsEveryone: host.everyone, active: true } : {}),
    }).where(and(eq(bookingPages.id, link.page.id), bookingPages.forClientLink))
    if (host) {
      await tx.delete(bookingPageHosts).where(eq(bookingPageHosts.bookingPageId, link.page.id))
      await saveHosts(tx, link.page.id, link.businessId, host.people)
    }
    await tx.update(clientLinks).set(who).where(eq(clientLinks.id, link.id))
  })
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
    if (!link || link.endedAt || (link.sessions !== null && used >= link.sessions)) throw new NoSessionsLeft()
    return save(tx)
  })
}

/** Emails someone their link. `from` is whoever on the host's side asked for it, and gets the replies. */
export async function sendClientLink(link: ClientLink, from: { fullName: string; email: string }): Promise<boolean> {
  const url = clientLinkUrl(link.id)
  if (!url) return false
  const { limits } = await workspacePlan(link.businessId)
  const options = lengthOptions(link.page)
  return sendEmail(link.guestEmail, clientLinkEmail({
    guestName: link.guestName, hostName: from.fullName, businessName: link.businessName, title: link.title, length: lengthText(options), price: priceText(options), sessions: link, lastDay: lastDayOf(link), url,
    ...senderMark({ ...link, id: link.businessId }), color: limits.brandColor ? link.brandColor : null, hideBranding: limits.hideBranding,
  }), { replyTo: from.email, idempotencyKey: `client-link:${link.id}:${Date.now()}` })
}
