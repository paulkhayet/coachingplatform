import postgres from 'postgres'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { adminDb } from '@/db/server'
import { analyticsFor } from '@/lib/booking/analytics'
import { periodFor } from '@/lib/booking/analytics-view'
import { DB_URL, as, createUser, resetDatabase } from './helpers'

const LA = 'America/Los_Angeles'
const now = new Date('2026-12-29T18:30:00Z')

describe.skipIf(!DB_URL)('analytics (D-145)', () => {
  let sql: postgres.Sql
  let biz: string
  let other: string
  let page: string
  const member: Record<string, { user: string; id: string }> = {}

  /** Bookings an hour apart, so nobody's ever double-booked. */
  let hour = 0
  const book = async (host: string, made: string, over: Record<string, unknown> = {}) => {
    const starts = (over.starts_at as string) ?? new Date(Date.UTC(2027, 0, 11, 18) + 3_600_000 * hour++).toISOString()
    const minutes = (over.minutes as number) ?? 30
    const { minutes: _, ...rest } = over
    const row = { business_id: biz, booking_page_id: page, host_membership_id: member[host].id, host_user_id: member[host].user, title: 'Intro', starts_at: starts, ends_at: new Date(new Date(starts).getTime() + minutes * 60_000).toISOString(),
      guest_name: 'Gus', guest_email: 'gus@example.com', location_type: 'phone', created_at: made, ...rest }
    return (await sql`INSERT INTO public.bookings ${sql(row as Record<string, string>)} RETURNING id`)[0].id as string
  }
  const count = (person: string | null = null, businessId = biz, range: '30d' | '12w' | '12m' = '30d') => analyticsFor({ businessId, person: person && member[person].id, period: periodFor(range, now, LA), timeZone: LA })

  beforeAll(async () => {
    process.env.DATABASE_URL = DB_URL!
    sql = postgres(DB_URL!, { max: 1, onnotice: () => {} })
    await resetDatabase(sql)
    const owner = await createUser(sql, 'ann@example.com', 'Ann Ito')
    biz = await as(sql, owner, async (tx) => (await tx<{ id: string }[]>`SELECT public.create_business('Trio', 'trio', ${LA}) AS id`)[0].id)
    other = await as(sql, owner, async (tx) => (await tx<{ id: string }[]>`SELECT public.create_business('Elsewhere', 'elsewhere', ${LA}) AS id`)[0].id)
    member.ann = { user: owner, id: (await sql`UPDATE public.memberships SET coaches = true WHERE business_id = ${biz} RETURNING id`)[0].id }
    for (const [key, name] of [['bo', 'Bo Lund'], ['cy', 'Cy Park']]) {
      const user = await createUser(sql, `${key}@example.com`, name)
      member[key] = { user, id: (await sql`INSERT INTO public.memberships (business_id, user_id, role, coaches) VALUES (${biz}, ${user}, 'coach', true) RETURNING id`)[0].id }
    }
    page = (await sql`INSERT INTO public.booking_pages (business_id, slug, title, duration_minutes, location_type, host_membership_id) VALUES (${biz}, 'intro', 'Intro call', 30, 'phone', ${member.ann.id}) RETURNING id`)[0].id
  })
  afterAll(async () => {
    await (adminDb() as unknown as { $client: postgres.Sql }).$client.end()
    await sql?.end()
  })

  it('is all zeros before anyone books', async () => {
    expect(await count()).toMatchObject({ made: 0, before: 0, cancelled: 0, cancelledByGuests: 0, paidCents: 0, minutes: 0, aheadSeconds: null, days: [], types: [], weekdays: [], hours: [] })
    expect((await count()).people.map((p) => [p.name, p.n, p.active])).toEqual([['Ann Ito', 0, true], ['Bo Lund', 0, true], ['Cy Park', 0, true]])
  })

  it('counts bookings once they’ve gone through, cancelled or not, and nothing else', async () => {
    await book('ann', '2026-12-20T20:00:00Z')
    await book('ann', '2026-12-20T20:00:00Z', { status: 'cancelled', cancelled_by: 'guest', cancelled_at: '2026-12-21T20:00:00Z' })
    await book('bo', '2026-12-21T20:00:00Z', { status: 'cancelled', cancelled_by: 'business', needs_approval: true, approved_at: '2026-12-21T21:00:00Z', minutes: 60 })
    // Declined, waiting, never paid for, approved but cancelled before paying, and run out.
    await book('bo', '2026-12-21T20:00:00Z', { status: 'cancelled', cancelled_by: 'business', needs_approval: true })
    await book('bo', '2026-12-21T20:00:00Z', { status: 'requested', needs_approval: true, hold_expires_at: '2027-01-01T00:00:00Z' })
    await book('bo', '2026-12-21T20:00:00Z', { status: 'expired', payment_status: 'pending', price_cents: 5000 })
    await book('bo', '2026-12-21T20:00:00Z', { status: 'cancelled', cancelled_by: 'guest', needs_approval: true, approved_at: '2026-12-21T21:00:00Z', payment_status: 'pending', price_cents: 5000 })
    const a = await count()
    expect(a).toMatchObject({ made: 3, cancelled: 2, cancelledByGuests: 1, minutes: 30, before: 0 })
    expect([...a.days].sort((x, y) => x.day.localeCompare(y.day))).toEqual([{ day: '2026-12-20', n: 2, cancelled: 1 }, { day: '2026-12-21', n: 1, cancelled: 1 }])
    expect(a.types).toEqual([{ title: 'Intro call', n: 3, visitors: 0, booked: 0 }])
    expect(a).toMatchObject({ completed: 0, upcoming: 1, moved: 0, lengths: [{ minutes: 30, n: 2 }, { minutes: 60, n: 1 }] })
  })

  it('uses the business’s own days and hours', async () => {
    // 11:30 PM on December 1 in Los Angeles, for 9 AM on a Tuesday there.
    await book('cy', '2026-12-02T07:30:00Z', { starts_at: '2027-02-02T17:00:00Z' })
    const a = await count('cy')
    expect(a).toMatchObject({ made: 1, days: [{ day: '2026-12-01', n: 1, cancelled: 0 }], weekdays: [{ day: 2, n: 1 }], hours: [{ hour: 9, n: 1 }] })
    expect(a.aheadSeconds).toBeCloseTo((Date.parse('2027-02-02T17:00:00Z') - Date.parse('2026-12-02T07:30:00Z')) / 1000)
  })

  it('compares with the time before, up to the same point', async () => {
    await book('cy', '2026-11-01T20:00:00Z')
    await book('cy', '2026-11-30T07:59:00Z') // The day before the 30 begin, but later than this time of day.
    await book('cy', '2026-10-30T20:00:00Z') // Too long ago for either.
    expect(await count('cy')).toMatchObject({ made: 1, before: 1 })
    expect((await count('cy', biz, '12w')).made).toBe(4)
  })

  it('adds up what guests paid and weren’t given back', async () => {
    await book('cy', '2026-12-10T20:00:00Z', { payment_status: 'paid', price_cents: 5000 })
    await book('cy', '2026-12-10T20:00:00Z', { payment_status: 'refunded', price_cents: 7000, status: 'cancelled', cancelled_by: 'guest' })
    // Cancelled too late for a refund, and a refund that didn't go through.
    await book('cy', '2026-12-10T20:00:00Z', { payment_status: 'paid', price_cents: 300, status: 'cancelled', cancelled_by: 'guest' })
    await book('cy', '2026-12-10T20:00:00Z', { payment_status: 'refund_failed', price_cents: 20, status: 'cancelled', cancelled_by: 'business' })
    expect((await count('cy')).paidCents).toBe(5320)
    expect((await count('bo')).paidCents).toBe(0)
  })

  it('counts a meeting with several hosts once, and for each of them', async () => {
    const before = { all: await count(), bo: await count('bo'), cy: await count('cy') }
    const starts_at = '2027-03-01T18:00:00Z'
    const main = await book('ann', '2026-12-15T20:00:00Z', { starts_at, minutes: 60 })
    await book('bo', '2026-12-15T20:00:00Z', { starts_at, minutes: 60, main_booking_id: main, guest_email: null })
    const after = { all: await count(), bo: await count('bo'), cy: await count('cy') }
    expect([after.all.made - before.all.made, after.all.minutes - before.all.minutes]).toEqual([1, 60])
    expect([after.bo.made - before.bo.made, after.bo.minutes - before.bo.minutes]).toEqual([1, 60])
    expect(after.cy).toEqual({ ...before.cy, people: after.cy.people })
    const of = (a: typeof after.all, name: string) => a.people.find((p) => p.name === name)!
    for (const name of ['Ann Ito', 'Bo Lund']) expect([of(after.all, name).n - of(before.all, name).n, of(after.all, name).minutes - of(before.all, name).minutes]).toEqual([1, 60])
  })

  it('counts each guest in a group event, but its time once', async () => {
    const before = await count('bo')
    const starts_at = '2027-03-02T18:00:00Z'
    const session = await book('bo', '2026-12-16T20:00:00Z', { starts_at, minutes: 60, places: 5, guest_email: null, guest_name: 'a group' })
    for (const guest of ['ada', 'ben', 'cat']) await book('bo', '2026-12-16T20:00:00Z', { starts_at, minutes: 60, session_id: session, guest_email: `${guest}@example.com` })
    await sql`UPDATE public.bookings SET status = 'cancelled', cancelled_by = 'guest', cancelled_at = now() WHERE guest_email = 'cat@example.com'`
    const after = await count('bo')
    expect([after.made - before.made, after.cancelled - before.cancelled, after.minutes - before.minutes]).toEqual([3, 1, 60])
  })

  it('says which have happened and which were moved', async () => {
    const before = await count('ann')
    await book('ann', '2026-12-17T20:00:00Z', { starts_at: '2026-12-28T18:00:00Z' })
    await book('ann', '2026-12-17T20:00:00Z', { starts_at: '2026-12-29T18:15:00Z', moves: 2 }) // Still going on.
    const after = await count('ann')
    expect([after.completed - before.completed, after.upcoming - before.upcoming, after.moved - before.moved]).toEqual([1, 1, 1])
    expect(after.completed + after.upcoming + after.cancelled).toBe(after.made)
  })

  it('can show one event type', async () => {
    const [other_type] = await sql`INSERT INTO public.booking_pages (business_id, slug, title, duration_minutes, location_type, host_membership_id) VALUES (${biz}, 'review', 'Review', 45, 'phone', ${member.bo.id}) RETURNING id`
    await book('bo', '2026-12-18T20:00:00Z', { booking_page_id: other_type.id, minutes: 45 })
    const only = await analyticsFor({ businessId: biz, type: other_type.id as string, period: periodFor('30d', now, LA), timeZone: LA })
    expect(only).toMatchObject({ made: 1, minutes: 45, types: [{ title: 'Review', n: 1 }], lengths: [{ minutes: 45, n: 1 }] })
    expect(only.people.map((p) => [p.name, p.n])).toEqual([['Bo Lund', 1], ['Ann Ito', 0], ['Cy Park', 0]])
    await sql`DELETE FROM public.bookings WHERE booking_page_id = ${other_type.id}`
    await sql`DELETE FROM public.booking_pages WHERE id = ${other_type.id}`
  })

  it('keeps each business and person apart, and adds up to the same total everywhere', async () => {
    expect((await count(null, other)).made).toBe(0)
    const a = await count()
    const total = (rows: { n: number }[]) => rows.reduce((sum, r) => sum + r.n, 0)
    expect([total(a.days), total(a.types), total(a.weekdays), total(a.hours)]).toEqual([a.made, a.made, a.made, a.made])
    for (const who of ['ann', 'bo', 'cy']) {
      const one = await count(who)
      expect(a.people.find((p) => p.id === member[who].id)).toMatchObject({ n: one.made, cancelled: one.cancelled, minutes: one.minutes })
    }
  })

  it('keeps counting someone who left, and an event type that’s gone', async () => {
    const { made } = await count()
    await sql`UPDATE public.memberships SET status = 'inactive' WHERE id = ${member.cy.id}`
    await sql`DELETE FROM public.booking_pages WHERE id = ${page}`
    const a = await count()
    expect(a.made).toBe(made)
    expect(a.people.find((p) => p.name === 'Cy Park')).toMatchObject({ active: false })
    expect(a.types).toEqual([{ title: 'Intro', n: made, visitors: 0, booked: 0 }])
  })
})
