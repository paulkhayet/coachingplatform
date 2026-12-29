import 'server-only'
import { createHmac } from 'node:crypto'
import { and, eq, isNotNull, lt, sql } from 'drizzle-orm'
import { adminDb } from '@/db/server'
import { bookingPages, businesses, memberships, pageVisits } from '@/db/schema'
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

/** The page at a public link. Null when there's nothing there to visit. */
export async function visitedPage(business: string, page: string | null): Promise<{ businessId: string; pageId: string | null } | null> {
  if (!SLUG_PATTERN.test(business) || (page !== null && !PAGE_SLUG_PATTERN.test(page))) return null
  const [row] = await adminDb().select({ businessId: businesses.id, pageId: bookingPages.id }).from(businesses)
    .leftJoin(bookingPages, and(eq(bookingPages.businessId, businesses.id), page === null ? sql`false` : eq(bookingPages.slug, page), eq(bookingPages.active, true), eq(bookingPages.forClientLink, false)))
    .where(eq(businesses.slug, business)).limit(1)
  return !row || (page !== null && !row.pageId) ? null : row
}

export interface Visit {
  businessId: string
  /** Null for the page that lists every event type. */
  pageId: string | null
  source?: unknown
  choseTime?: boolean
  bookingId?: string
}

/**
 * Counts someone opening a page, choosing a time or booking. Doing it again the same day adds to the same visit.
 * Leaves out robots, and the account's own people while they're signed in. Says whether it counted.
 */
export async function countVisit({ businessId, pageId, source, choseTime = false, bookingId }: Visit, from: { headers: Pick<Headers, 'get'>; userId?: string }, now = new Date()): Promise<boolean> {
  const address = visitorAddress(from.headers)
  const browser = from.headers.get('user-agent')
  if (!address || !browser || BOTS.test(browser)) return false
  const db = adminDb()
  if (from.userId) {
    const [member] = await db.select({ id: memberships.id }).from(memberships).where(and(eq(memberships.businessId, businessId), eq(memberships.userId, from.userId), eq(memberships.status, 'active'))).limit(1)
    if (member) return false
  }
  // Someone who booked has been limited already.
  if (!bookingId && !(await allow('visitsPerAddress', address))) return false

  const secret = deriveKey(process.env.GOOGLE_TOKEN_ENCRYPTION_KEY ?? '', 'visits')
  const key = (...parts: string[]) => createHmac('sha256', secret).update([now.toISOString().slice(0, 10), businessId, address, browser, ...parts].join('\n')).digest('base64url').slice(0, 32)
  const visitorKey = key()
  const at = sql`${now.toISOString()}::timestamptz`
  const earlier = (column: 'visitor' | 'source') => sql`(select v.${sql.raw(column)} from public.page_visits v where v.business_id = ${businessId}::uuid and v.created_at > ${at} - interval '1 day' and v.visitor_key = ${visitorKey} and v.${sql.raw(column)} is not null order by v.created_at limit 1)`
  await db.execute(sql`
    insert into public.page_visits (business_id, booking_page_id, on_index, visitor, visitor_key, visit_key, source, chose_time, booking_id, created_at)
    values (${businessId}::uuid, ${pageId}::uuid, ${pageId === null}, coalesce(${earlier('visitor')}, gen_random_uuid()), ${visitorKey}, ${key(pageId ?? 'index')},
      coalesce(${earlier('source')}, ${cleanSource(source)}::text), ${choseTime || Boolean(bookingId)}, ${bookingId ?? null}::uuid, ${at})
    on conflict (visit_key) do update set
      chose_time = page_visits.chose_time or excluded.chose_time,
      source = coalesce(page_visits.source, excluded.source),
      -- Someone who books twice stays booked, even if they don't finish the second one.
      booking_id = case when excluded.booking_id is null or exists (select 1 from public.bookings b where b.id = page_visits.booking_id and b.status = 'confirmed') then page_visits.booking_id else excluded.booking_id end`)
  return true
}

/** Wipes what tells one visitor from another once it's a day old, and forgets visits too old to show. Called on the reminder schedule. */
export async function clearVisitKeys(now = new Date()) {
  const db = adminDb()
  await db.update(pageVisits).set({ visitorKey: null, visitKey: null }).where(and(isNotNull(pageVisits.visitKey), lt(pageVisits.createdAt, new Date(now.getTime() - DAY_MS))))
  await db.delete(pageVisits).where(lt(pageVisits.createdAt, new Date(now.getTime() - KEEP_MS)))
}
