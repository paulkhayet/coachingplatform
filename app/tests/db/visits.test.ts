import postgres from 'postgres'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { adminDb } from '@/db/server'
import { analyticsFor } from '@/lib/booking/analytics'
import { periodFor } from '@/lib/booking/analytics-view'
import { clearVisitKeys, countVisit, visitedPage } from '@/lib/booking/visits'
import { LIMITS } from '@/lib/rate-limit'
import { DB_URL, as, createUser, resetDatabase } from './helpers'

const LA = 'America/Los_Angeles'
const now = new Date('2027-06-15T18:00:00Z')
const minutes = (n: number) => new Date(now.getTime() + n * 60_000)
const days = (n: number) => minutes(n * 24 * 60)
const guest = (ip: string, agent = 'Mozilla/5.0 (iPhone) Safari/605') => ({ headers: new Headers({ 'x-forwarded-for': ip, 'user-agent': agent }) })

describe.skipIf(!DB_URL)('visits to booking pages (D-146)', () => {
  let sql: postgres.Sql
  let biz: string
  let ann: { user: string; member: string }
  let bo: { user: string; member: string }
  const page: Record<string, string> = {}
  let hour = 0

  const book = async (type: string, over: Record<string, unknown> = {}) => {
    const starts = new Date(Date.UTC(2027, 6, 1, 0) + 3_600_000 * hour++)
    const row = { business_id: biz, booking_page_id: page[type], host_membership_id: ann.member, host_user_id: ann.user, title: type, starts_at: starts.toISOString(), ends_at: new Date(starts.getTime() + 1_800_000).toISOString(),
      guest_name: 'Gus', guest_email: 'gus@example.com', location_type: 'phone', created_at: now.toISOString(), ...over }
    return (await sql`INSERT INTO public.bookings ${sql(row as Record<string, string>)} RETURNING id`)[0].id as string
  }
  const visit = (type: string | null, from: ReturnType<typeof guest> & { userId?: string }, more: Partial<Parameters<typeof countVisit>[0]> = {}, at = now) => countVisit({ businessId: biz, pageId: type && page[type], ...more }, from, at)
  const numbers = (over: { person?: string; type?: string; at?: Date } = {}) => analyticsFor({ businessId: biz, person: over.person, type: over.type, period: periodFor('30d', over.at ?? minutes(60), LA), timeZone: LA })
  const rows = async () => (await sql`SELECT * FROM public.page_visits ORDER BY created_at, on_index DESC`) as unknown as Record<string, unknown>[]

  beforeAll(async () => {
    process.env.DATABASE_URL = DB_URL!
    process.env.GOOGLE_TOKEN_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString('base64')
    sql = postgres(DB_URL!, { max: 1, onnotice: () => {} })
    await resetDatabase(sql)
    const owner = await createUser(sql, 'ann@example.com', 'Ann Ito')
    biz = await as(sql, owner, async (tx) => (await tx<{ id: string }[]>`SELECT public.create_business('Trio', 'trio', ${LA}) AS id`)[0].id)
    ann = { user: owner, member: (await sql`UPDATE public.memberships SET coaches = true WHERE business_id = ${biz} RETURNING id`)[0].id }
    const user = await createUser(sql, 'bo@example.com', 'Bo Lund')
    bo = { user, member: (await sql`INSERT INTO public.memberships (business_id, user_id, role, coaches) VALUES (${biz}, ${user}, 'coach', true) RETURNING id`)[0].id }
    for (const [slug, host] of [['intro', ann.member], ['review', bo.member], ['either', null]] as const) {
      page[slug] = (await sql`INSERT INTO public.booking_pages (business_id, slug, title, duration_minutes, location_type, host_membership_id) VALUES (${biz}, ${slug}, ${slug}, 30, 'phone', ${host}) RETURNING id`)[0].id
    }
    for (const m of [ann, bo]) await sql`INSERT INTO public.booking_page_hosts (booking_page_id, membership_id, business_id) VALUES (${page.either}, ${m.member}, ${biz})`
  })
  beforeEach(async () => {
    await sql`DELETE FROM public.page_visits`
    await sql`DELETE FROM public.bookings`
    await sql`DELETE FROM public.rate_limits`
  })
  afterAll(async () => {
    await (adminDb() as unknown as { $client: postgres.Sql }).$client.end()
    await sql?.end()
  })

  it('finds the page at a public link, and nothing at others', async () => {
    expect(await visitedPage('trio', 'intro')).toEqual({ businessId: biz, pageId: page.intro, groupId: null })
    expect(await visitedPage('trio', null)).toEqual({ businessId: biz, pageId: null, groupId: null })
    await sql`UPDATE public.booking_pages SET active = false WHERE id = ${page.intro}`
    for (const [b, p] of [['trio', 'intro'], ['trio', 'nope'], ['nobody', null], ['nobody', 'intro'], ['A b', null], ['trio', '../x']] as const) expect(await visitedPage(b, p)).toBeNull()
    await sql`UPDATE public.booking_pages SET active = true WHERE id = ${page.intro}`
  })

  it('counts someone once a day, however many pages they open', async () => {
    await visit(null, guest('203.0.113.1'), { source: 'instagram' })
    await visit('intro', guest('203.0.113.1'), {}, minutes(1))
    await visit('intro', guest('203.0.113.1'), { choseTime: true }, minutes(2))
    await visit('intro', guest('203.0.113.1'), {}, minutes(3))
    await visit('review', guest('203.0.113.1'), { source: 'google' }, minutes(4))
    await visit('intro', guest('203.0.113.1', 'Mozilla/5.0 (Macintosh) Firefox/140'), {}, minutes(5))
    const saved = await rows()
    expect(saved.map((r) => [r.on_index, r.chose_time, r.source])).toEqual([[true, false, 'Instagram'], [false, true, 'Instagram'], [false, false, 'Instagram'], [false, false, null]])
    const a = await numbers()
    expect(a.visitors).toEqual({ n: 2, before: 0, chose: 1, booked: 0 })
    expect(a.sources).toEqual([{ source: 'Instagram', n: 1, booked: 0 }, { source: null, n: 1, booked: 0 }])
    expect(a.types).toEqual([{ title: 'intro', n: 0, visitors: 2, booked: 0 }, { title: 'review', n: 0, visitors: 1, booked: 0 }])
    // Back the next day: another visit.
    await visit('intro', guest('203.0.113.1'), {}, days(1))
    expect((await numbers({ at: days(1) })).visitors.n).toBe(3)
  })

  it('leaves out robots, people it can’t tell apart, and the account’s own people', async () => {
    expect(await visit('intro', guest('203.0.113.2', 'Mozilla/5.0 (compatible; Googlebot/2.1)'))).toBe(false)
    expect(await visit('intro', { headers: new Headers({ 'user-agent': 'Mozilla/5.0' }) })).toBe(false)
    expect(await visit('intro', { headers: new Headers({ 'x-forwarded-for': '203.0.113.2' }) })).toBe(false)
    expect(await visit('intro', { ...guest('203.0.113.2'), userId: bo.user })).toBe(false)
    expect(await rows()).toHaveLength(0)
    // Someone else who happens to be signed in is a visitor like any other.
    expect(await visit('intro', { ...guest('203.0.113.2'), userId: '00000000-0000-4000-8000-000000000000' })).toBe(true)
  })

  it('stops counting an address that sends far too many, but never a booking', async () => {
    await visit('intro', guest('203.0.113.3'))
    await sql`UPDATE public.rate_limits SET hits = ${LIMITS.visitsPerAddress.max}`
    expect(await visit('intro', guest('203.0.113.3', 'Another/1.0'))).toBe(false)
    expect(await visit('intro', guest('203.0.113.3'), { bookingId: await book('intro') })).toBe(true)
  })

  it('counts a visit as booked once the booking has gone through', async () => {
    const paying = await book('intro', { status: 'pending_payment', payment_status: 'pending', price_cents: 5000, hold_expires_at: minutes(30).toISOString() })
    const asking = await book('intro', { status: 'requested', needs_approval: true, hold_expires_at: days(1).toISOString() })
    const free = await book('intro')
    for (const [i, id] of [paying, asking, free].entries()) await visit('intro', guest(`203.0.113.${10 + i}`), { bookingId: id })
    await visit('intro', guest('203.0.113.13'), { choseTime: true })
    expect((await numbers()).visitors).toEqual({ n: 4, before: 0, chose: 4, booked: 1 })
    await sql`UPDATE public.bookings SET status = 'confirmed', payment_status = 'paid' WHERE id = ${paying}`
    await sql`UPDATE public.bookings SET status = 'confirmed', approved_at = now() WHERE id = ${asking}`
    await sql`UPDATE public.bookings SET status = 'cancelled', cancelled_by = 'guest' WHERE id = ${free}`
    const a = await numbers()
    expect(a.visitors.booked).toBe(3)
    expect([a.types[0], a.visitDays, a.sources]).toEqual([{ title: 'intro', n: 3, visitors: 4, booked: 3 }, [{ day: '2027-06-15', n: 4, chose: 4, booked: 3 }], [{ source: null, n: 4, booked: 3 }]])
  })

  it('keeps someone booked when they start a second booking and don’t finish', async () => {
    const unpaid = await book('intro', { status: 'expired', payment_status: 'pending', price_cents: 5000 })
    await visit('intro', guest('203.0.113.4'), { bookingId: unpaid })
    const real = await book('intro')
    await visit('intro', guest('203.0.113.4'), { bookingId: real })
    await visit('intro', guest('203.0.113.4'), { bookingId: await book('intro', { status: 'expired', payment_status: 'pending', price_cents: 5000 }) })
    expect((await rows()).map((r) => r.booking_id)).toEqual([real])
  })

  it('forgets who was who after a day, and still counts the same', async () => {
    await visit(null, guest('203.0.113.5'))
    await visit('intro', guest('203.0.113.5'))
    await visit('intro', guest('203.0.113.6'))
    const before = await numbers()
    await clearVisitKeys(minutes(23 * 60))
    expect((await rows()).every((r) => r.visitor_key && r.visit_key)).toBe(true)
    expect(JSON.stringify(await rows())).not.toContain('203.0.113')
    await clearVisitKeys(minutes(24 * 60 + 1))
    const after = await rows()
    expect(after.map((r) => [r.visitor_key, r.visit_key])).toEqual(Array(3).fill([null, null]))
    expect(await numbers()).toEqual(before)
    expect(before.visitors.n).toBe(2)
    // And lets go of the rest once it's too old to show.
    await clearVisitKeys(days(24 * 30))
    expect(await rows()).toHaveLength(3)
    await clearVisitKeys(days(26 * 31))
    expect(await rows()).toHaveLength(0)
  })

  it('shows one event type, or the ones a person hosts, shared ones too', async () => {
    await visit(null, guest('203.0.113.20'))
    await visit('intro', guest('203.0.113.21'))
    await visit('review', guest('203.0.113.22'))
    await visit('either', guest('203.0.113.23'), { bookingId: await book('either') })
    expect((await numbers()).visitors.n).toBe(4)
    expect((await numbers({ type: page.review })).visitors.n).toBe(1)
    const his = await numbers({ person: bo.member })
    // Ann hosted the shared one, so it's among his visitors but not his bookings.
    expect([his.visitors.n, his.visitors.booked, his.made]).toEqual([2, 1, 0])
    expect(his.types.map((t) => t.title).sort()).toEqual(['either', 'review'])
  })

  it('compares with the time before, and never mixes accounts', async () => {
    await visit('intro', guest('203.0.113.30'), {}, days(-40))
    await visit('intro', guest('203.0.113.30'), {}, days(-41))
    await visit('intro', guest('203.0.113.30'), {}, days(-90))
    await visit('intro', guest('203.0.113.30'))
    expect((await numbers()).visitors).toMatchObject({ n: 1, before: 2 })
    const other = await as(sql, ann.user, async (tx) => (await tx<{ id: string }[]>`SELECT public.create_business('Elsewhere', 'elsewhere', ${LA}) AS id`)[0].id)
    expect((await analyticsFor({ businessId: other, period: periodFor('30d', now, LA), timeZone: LA })).visitors.n).toBe(0)
    // The same person is somebody else to another account.
    await countVisit({ businessId: other, pageId: null }, guest('203.0.113.30'), now)
    const seen = await sql`SELECT DISTINCT visitor, visitor_key FROM public.page_visits WHERE created_at = ${now.toISOString()}`
    expect([new Set(seen.map((r) => r.visitor)).size, new Set(seen.map((r) => r.visitor_key)).size]).toEqual([2, 2])
    await sql`DELETE FROM public.businesses WHERE id = ${other}`
    expect(await sql`SELECT 1 FROM public.page_visits WHERE business_id = ${other}`).toHaveLength(0)
  })

  it('keeps counting visits to an event type that’s gone, without taking them for the main page', async () => {
    const [gone] = await sql`INSERT INTO public.booking_pages (business_id, slug, title, duration_minutes, location_type, host_membership_id) VALUES (${biz}, 'gone', 'Gone', 30, 'phone', ${ann.member}) RETURNING id`
    await countVisit({ businessId: biz, pageId: gone.id as string }, guest('203.0.113.40'), now)
    await visit(null, guest('203.0.113.40'))
    await sql`DELETE FROM public.booking_pages WHERE id = ${gone.id}`
    expect((await rows()).map((r) => [r.on_index, r.booking_page_id])).toEqual([[true, null], [false, null]])
    const a = await numbers()
    expect([a.visitors.n, a.types]).toEqual([1, []])
  })

  it('is closed to everyone but the server', async () => {
    await visit('intro', guest('203.0.113.50'))
    for (const who of [null, ann.user]) {
      await expect(as(sql, who, (tx) => tx`SELECT * FROM public.page_visits`)).rejects.toThrow(/permission denied/)
      await expect(as(sql, who, (tx) => tx`DELETE FROM public.page_visits`)).rejects.toThrow(/permission denied/)
    }
  })
})
