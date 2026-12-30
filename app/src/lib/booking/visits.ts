import 'server-only'
import { createHmac } from 'node:crypto'
import { and, eq, isNotNull, lt, sql } from 'drizzle-orm'
import { adminDb } from '@/db/server'
import { bookingPages, businesses, memberships, pageVisits, routingStarts, siteVisits, teamGroups } from '@/db/schema'
import { deriveKey } from '@/lib/booking/policy'
import { cleanSource } from '@/lib/booking/visit-source'
import { allow, visitorAddress } from '@/lib/rate-limit'
import { SLUG_PATTERN } from '@/lib/validation'
import { PAGE_SLUG_PATTERN } from './schemas'

// Counting visits to booking pages for Analytics (D-146), without cookies and without keeping anything that says who
// someone is. For a day we remember a scrambled form of their internet address and browser, so the same person counts
// once a day and we know whether they booked. After that only the count is left.

const DAY_MS = 86_400_000
/** Analytics looks back 12 months and compares them with the 12 before. */
const KEEP_MS = 25 * 31 * DAY_MS
const BOTS = /bot\b|crawl|spider|slurp|preview|headless|lighthouse|monitor|facebookexternalhit|whatsapp\/|curl|wget|python|axios|node-fetch/i

type Sent = Pick<Headers, 'get'>

/**
 * Who's visiting, as far as we can say: their address, and a way to make keys that only match again on the same day. Null
 * for robots, and for anyone we couldn't tell apart from others.
 */
export function visitorFrom(headers: Sent, now: Date) {
  const address = visitorAddress(headers)
  const browser = headers.get('user-agent')
  if (!address || !browser || BOTS.test(browser)) return null
  const secret = deriveKey(process.env.GOOGLE_TOKEN_ENCRYPTION_KEY ?? '', 'visits')
  const key = (about: string, ...parts: string[]) => createHmac('sha256', secret).update([now.toISOString().slice(0, 10), about, address, browser, ...parts].join('\n')).digest('base64url').slice(0, 32)
  return { address, key }
}

/** The page at a public link. Null when there's nothing there to visit. */
export async function visitedPage(business: string, page: string | null): Promise<{ businessId: string; pageId: string | null; groupId: string | null } | null> {
  if (!SLUG_PATTERN.test(business) || (page !== null && !PAGE_SLUG_PATTERN.test(page))) return null
  const [row] = await adminDb().select({ businessId: businesses.id, pageId: bookingPages.id, groupId: teamGroups.id }).from(businesses)
    .leftJoin(bookingPages, and(eq(bookingPages.businessId, businesses.id), page === null ? sql`false` : eq(bookingPages.slug, page), eq(bookingPages.active, true), eq(bookingPages.forClientLink, false)))
    // The two never share a link (D-152).
    .leftJoin(teamGroups, and(eq(teamGroups.businessId, businesses.id), page === null ? sql`false` : eq(teamGroups.slug, page)))
    .where(eq(businesses.slug, business)).limit(1)
  return !row || (page !== null && !row.pageId && !row.groupId) ? null : row
}

export interface Visit {
  businessId: string
  /** Null for the page that lists every event type. */
  pageId: string | null
  /** The group whose page it is, which lists only its event types (D-152). */
  groupId?: string | null
  source?: unknown
  choseTime?: boolean
  bookingId?: string
}

/**
 * Counts someone opening a page, choosing a time or booking. Doing it again the same day adds to the same visit.
 * Leaves out robots, and the account's own people while they're signed in. Says whether it counted.
 */
export async function countVisit({ businessId, pageId, groupId = null, source, choseTime = false, bookingId }: Visit, from: { headers: Sent; userId?: string }, now = new Date()): Promise<boolean> {
  const who = visitorFrom(from.headers, now)
  if (!who) return false
  const db = adminDb()
  if (from.userId && await worksHere(businessId, from.userId)) return false
  // Someone who booked has been limited already.
  if (!bookingId && !(await allow('visitsPerAddress', who.address))) return false

  const visitorKey = who.key(businessId)
  const at = sql`${now.toISOString()}::timestamptz`
  const earlier = (column: 'visitor' | 'source') => sql`(select v.${sql.raw(column)} from public.page_visits v where v.business_id = ${businessId}::uuid and v.created_at > ${at} - interval '1 day' and v.visitor_key = ${visitorKey} and v.${sql.raw(column)} is not null order by v.created_at limit 1)`
  await db.execute(sql`
    insert into public.page_visits (business_id, booking_page_id, group_id, on_index, visitor, visitor_key, visit_key, source, chose_time, booking_id, created_at)
    values (${businessId}::uuid, ${pageId}::uuid, ${groupId}::uuid, ${pageId === null}, coalesce(${earlier('visitor')}, gen_random_uuid()), ${visitorKey}, ${who.key(businessId, pageId ?? groupId ?? 'index')},
      coalesce(${earlier('source')}, ${cleanSource(source)}::text), ${choseTime || Boolean(bookingId)}, ${bookingId ?? null}::uuid, ${at})
    on conflict (visit_key) do update set
      chose_time = page_visits.chose_time or excluded.chose_time,
      source = coalesce(page_visits.source, excluded.source),
      -- Someone who books twice stays booked, even if they don't finish the second one.
      booking_id = case when excluded.booking_id is null or exists (select 1 from public.bookings b where b.id = page_visits.booking_id and b.status = 'confirmed') then page_visits.booking_id else excluded.booking_id end`)
  return true
}

/**
 * Counts someone answering a form (D-166), and gives that start back. Null for whoever isn't counted: robots, and the
 * account's own people while they're signed in.
 */
export async function countFormStart({ businessId, formId }: { businessId: string; formId: string }, from: { headers: Sent; userId?: string }, now = new Date()): Promise<string | null> {
  const who = visitorFrom(from.headers, now)
  if (!who || (from.userId && await worksHere(businessId, from.userId)) || !(await allow('visitsPerAddress', who.address))) return null
  const [start] = await adminDb().insert(routingStarts).values({ businessId, formId, visitKey: who.key(businessId, 'form', formId), createdAt: now })
    // Changes nothing, but gives the one from earlier back.
    .onConflictDoUpdate({ target: routingStarts.visitKey, set: { formId } }).returning({ id: routingStarts.id })
  return start.id
}

async function worksHere(businessId: string, userId: string) {
  const [member] = await adminDb().select({ id: memberships.id }).from(memberships).where(and(eq(memberships.businessId, businessId), eq(memberships.userId, userId), eq(memberships.status, 'active'))).limit(1)
  return Boolean(member)
}

/** Wipes what tells one visitor from another once it's a day old, and forgets visits too old to show. Called on the reminder schedule. */
export async function clearVisitKeys(now = new Date()) {
  const db = adminDb()
  await db.update(pageVisits).set({ visitorKey: null, visitKey: null }).where(and(isNotNull(pageVisits.visitKey), lt(pageVisits.createdAt, new Date(now.getTime() - DAY_MS))))
  await db.delete(pageVisits).where(lt(pageVisits.createdAt, new Date(now.getTime() - KEEP_MS)))
  await db.update(routingStarts).set({ visitKey: null }).where(and(isNotNull(routingStarts.visitKey), lt(routingStarts.createdAt, new Date(now.getTime() - DAY_MS))))
  await db.update(siteVisits).set({ visitorKey: null }).where(and(isNotNull(siteVisits.visitorKey), lt(siteVisits.createdAt, new Date(now.getTime() - DAY_MS))))
  await db.delete(siteVisits).where(lt(siteVisits.createdAt, new Date(now.getTime() - KEEP_MS)))
}
