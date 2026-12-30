import postgres from 'postgres'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { adminDb } from '@/db/server'
import type { EmailMessage } from '@/lib/booking/emails'
import { MAX_VOTERS } from '@/lib/booking/poll-votes'
import { bookPoll, changePoll, deletePoll, freeTimes, makePoll, pollById, pollIdFromToken, pollsFor, pollUrl, stillOpen, vote, type PollDetails } from '@/lib/booking/polls'
import { clientLinkIdFromToken } from '@/lib/booking/client-links'
import { bookingIdFromToken, cancelBooking, findPublicPage, listPublicPages } from '@/lib/booking/server'
import { DB_URL, as, createUser, resetDatabase } from './helpers'

// Meeting polls (D-170): answering without an account, and booking the winner with everyone who can come.

const outside = vi.hoisted(() => {
  process.env.GOOGLE_TOKEN_ENCRYPTION_KEY = 'A'.repeat(43) + '='
  return { busyTimes: vi.fn(async (..._args: unknown[]) => [] as { start: Date; end: Date }[]), createBookingEvent: vi.fn(async (..._args: unknown[]) => ({ id: 'ev' })), updateBookingEvent: vi.fn(async () => true), deleteBookingEvent: vi.fn(), sendEmail: vi.fn(async (..._args: unknown[]) => true) }
})
vi.mock('@/lib/google/calendar', async (original) => ({ ...(await original<object>()), ...outside, recentBusyTimes: outside.busyTimes }))
vi.mock('@/lib/email/server', () => ({ isEmailConfigured: true, sendEmail: outside.sendEmail, deliverEmail: vi.fn(async () => 'sent') }))

describe.skipIf(!DB_URL)('meeting polls (D-170)', () => {
  let sql: postgres.Sql
  let hal: { id: string; account: string; host: string }
  // A Monday. His hours are the usual 9 to 5 on weekdays, in UTC.
  const now = new Date('2031-06-02T08:00:00Z')
  const [tue, wed, evening] = ['2031-06-03T10:00:00.000Z', '2031-06-04T10:00:00.000Z', '2031-06-04T20:00:00.000Z']
  const details = (over: Partial<PollDetails['settings']> = {}, times = [tue, wed, evening]): PollDetails => ({ times, host: hal.host, settings: { title: 'Kickoff', description: null, durationMinutes: 60, locationType: 'in_person', locationDetail: '12 Main Street', ...over } })
  const poll = async (id: string) => (await pollById(id))!
  const say = async (id: string, name: string, times: string[], mine?: string) => vote(await poll(id), { name, email: `${name.toLowerCase()}@example.com`, timezone: 'Europe/Paris' }, times, mine)
  const emailsTo = (to: string) => outside.sendEmail.mock.calls.filter((c) => c[0] === to).map((c) => c[1] as EmailMessage)
  const rows = (pageId: string) => sql`SELECT guest_name, guest_email, session_id, status, places, guest_timezone FROM public.bookings WHERE booking_page_id = ${pageId} ORDER BY created_at, guest_name`

  beforeAll(async () => {
    process.env.DATABASE_URL = DB_URL!
    sql = postgres(DB_URL!, { max: 1, onnotice: () => {} })
    await resetDatabase(sql)
    const id = await createUser(sql, 'hal@example.com', 'Hal Host')
    const account = await as(sql, id, async (tx) => (await tx<{ id: string }[]>`SELECT public.create_personal_account('Hal Host', 'hal', 'UTC') AS id`)[0].id)
    const [{ host }] = await sql`SELECT host_membership_id AS host FROM public.booking_pages WHERE business_id = ${account}`
    hal = { id, account, host }
  })
  afterAll(async () => {
    await (adminDb() as unknown as { $client: postgres.Sql }).$client.end()
    await sql?.end()
  })
  beforeEach(async () => {
    for (const f of Object.values(outside)) f.mockClear()
    await sql`DELETE FROM public.bookings WHERE business_id = ${hal.account}`
  })

  it('has a link of its own kind, and never shows as an event type', async () => {
    const id = await makePoll(hal.account, hal.id, details())
    const token = pollUrl(id)!.split('/p/')[1]
    expect(pollIdFromToken(token)).toBe(id)
    expect([clientLinkIdFromToken(token), bookingIdFromToken(token), pollIdFromToken(`${token}x`)]).toEqual([null, null, null])
    const { page } = await poll(id)
    expect(await findPublicPage('hal', page.slug)).toBeNull()
    expect((await listPublicPages('hal'))!.pages.some((p) => p.id === page.id)).toBe(false)
    expect((await pollsFor(hal.account, hal.host)).map((p) => p.id)).toContain(id)
    expect(await pollsFor(hal.account, '00000000-0000-0000-0000-000000000000')).toEqual([])
    for (const table of ['polls', 'poll_votes']) await expect(as(sql, hal.id, (tx) => tx`SELECT * FROM ${sql(`public.${table}`)}`)).rejects.toThrow(/permission denied/)
  })

  it('offers any free time, and says which are in the usual hours', async () => {
    const { usual, any } = await freeTimes(hal.host, 60, now)
    const has = (list: Date[], t: string) => list.some((s) => s.toISOString() === t)
    expect([has(usual, tue), has(usual, evening), has(any, tue), has(any, evening)]).toEqual([true, false, true, true])
  })

  it('keeps one answer each, which they can change, and tells the host about new ones', async () => {
    const id = await makePoll(hal.account, hal.id, details())
    const ana = await say(id, 'Ana', [tue]) as { id: string }
    await say(id, 'Ben', [])
    expect(emailsTo('hal@example.com').map((m) => m.subject)).toEqual(['Ana answered “Kickoff”', 'Ben answered “Kickoff”'])
    expect(emailsTo('hal@example.com')[1].text).toMatch(/None of the times you offered/)
    // From the same browser, even with another address, and from another one with the same address.
    expect(await vote(await poll(id), { name: 'Ana B', email: 'ana.b@example.com', timezone: '' }, [wed], ana.id)).toEqual({ ok: true, id: ana.id })
    expect(await vote(await poll(id), { name: 'Ana C', email: 'ana.b@example.com', timezone: '' }, [tue, wed])).toEqual({ ok: true, id: ana.id })
    expect((await poll(id)).votes).toMatchObject([{ name: 'Ana C', email: 'ana.b@example.com', times: [tue, wed] }, { name: 'Ben', times: [] }])
    // But nobody can take over someone else's answer by typing their address while they have their own.
    expect(await say(id, 'Ben', [tue], ana.id)).toEqual({ ok: false, reason: 'email' })
    expect(outside.sendEmail).toHaveBeenCalledTimes(2)
    // An answer to one poll is nothing to another.
    const other = await makePoll(hal.account, hal.id, details())
    expect(await say(other, 'Cy', [tue], ana.id)).toMatchObject({ ok: true })
    expect((await poll(id)).votes).toHaveLength(2)
    // Taking a time out drops what they said about it.
    await changePoll(await poll(id), details({ title: 'Kickoff call' }, [wed]))
    expect(await poll(id)).toMatchObject({ times: [wed], page: { title: 'Kickoff call' }, votes: [{ times: [wed] }, { times: [] }] })
  })

  it('stops at the most people a group event can have, even for two at once', async () => {
    const id = await makePoll(hal.account, hal.id, details())
    const { id: pollId } = await poll(id)
    await sql`INSERT INTO public.poll_votes (poll_id, guest_name, guest_email, times) SELECT ${pollId}, 'P' || n, 'p' || n || '@example.com', '[]' FROM generate_series(1, ${MAX_VOTERS - 1}) n`
    const both = await Promise.all([say(id, 'Dee', [tue]), say(id, 'Eli', [tue])])
    expect(both.filter((r) => r.ok)).toHaveLength(1)
    expect(both.find((r) => !r.ok)).toEqual({ ok: false, reason: 'full' })
  })

  it('books the winner with everyone chosen, and emails each of them', async () => {
    const id = await makePoll(hal.account, hal.id, details())
    for (const name of ['Ana', 'Ben', 'Cy', 'Dee']) await say(id, name, name === 'Dee' ? [tue] : [tue, evening])
    outside.sendEmail.mockClear()
    const p = await poll(id)
    // Outside his usual hours, which the host can do.
    expect(await bookPoll(p, evening, p.votes.filter((v) => v.name !== 'Dee').map((v) => v.id), hal.id, now)).toEqual({ ok: true, missed: [] })
    const all = await rows(p.page.id)
    expect(all.filter((b) => b.session_id === null)).toMatchObject([{ guest_name: 'a group', places: 3, status: 'confirmed' }])
    expect(all.filter((b) => b.session_id !== null).map((b) => b.guest_name).sort()).toEqual(['Ana', 'Ben', 'Cy'])
    expect(all.find((b) => b.guest_name === 'Ana')!.guest_timezone).toBe('Europe/Paris')
    for (const name of ['ana', 'ben', 'cy']) expect(emailsTo(`${name}@example.com`).map((m) => m.subject)).toEqual(['Booked: Kickoff with Hal Host'])
    expect(emailsTo('dee@example.com')).toEqual([])
    // Nobody sees who else is coming, and he hears once.
    expect(emailsTo('ana@example.com')[0].text).not.toMatch(/Ben|Cy/)
    expect(emailsTo('hal@example.com').map((m) => m.subject)).toEqual(['New booking: Kickoff with 3 people'])
    for (const name of ['Ana', 'Ben', 'Cy']) expect(emailsTo('hal@example.com')[0].text).toContain(`${name} <${name.toLowerCase()}@example.com>`)
    const booked = await poll(id)
    expect(booked.booking).toMatchObject({ startsAt: new Date(evening) })
    expect(await bookPoll(booked, tue, booked.votes.map((v) => v.id), hal.id, now)).toEqual({ ok: false, reason: 'booked' })
    // Even from a page that was opened before.
    expect(await bookPoll(p, wed, p.votes.map((v) => v.id), hal.id, now)).toEqual({ ok: false, reason: 'booked' })
    expect(await rows(p.page.id)).toHaveLength(4)
    // Once it's cancelled, another time can be booked.
    await cancelBooking(booked.booking!.id, 'business', now)
    const again = await poll(id)
    expect(again.booking).toBeUndefined()
    expect(await bookPoll(again, tue, again.votes.map((v) => v.id), hal.id, now)).toEqual({ ok: true, missed: [] })
    expect((await poll(id)).booking).toMatchObject({ startsAt: new Date(tue) })
  })

  it('is an ordinary booking when one person is coming', async () => {
    const id = await makePoll(hal.account, hal.id, details())
    await say(id, 'Ana', [tue])
    const p = await poll(id)
    expect(await bookPoll(p, tue, [p.votes[0].id], hal.id, now)).toEqual({ ok: true, missed: [] })
    expect(await rows(p.page.id)).toMatchObject([{ guest_name: 'Ana', session_id: null, places: null }])
  })

  it('books nothing when the time has gone, or for two clicks at once', async () => {
    const id = await makePoll(hal.account, hal.id, details())
    for (const name of ['Ana', 'Ben']) await say(id, name, [tue, wed])
    const p = await poll(id)
    const everyone = p.votes.map((v) => v.id)
    await sql`INSERT INTO public.bookings (business_id, host_membership_id, host_user_id, title, starts_at, ends_at, guest_name, guest_email, location_type) VALUES (${hal.account}, ${hal.host}, ${hal.id}, 'Other', ${tue}, ${tue}::timestamptz + interval '30 minutes', 'Gus', 'gus@example.com', 'phone')`
    expect([...await stillOpen(p, now)].sort()).toEqual([wed, evening])
    outside.sendEmail.mockClear()
    expect(await bookPoll(p, tue, everyone, hal.id, now)).toEqual({ ok: false, reason: 'taken' })
    expect(outside.sendEmail).not.toHaveBeenCalled()
    expect(await bookPoll(p, wed, [], hal.id, now)).toEqual({ ok: false, reason: 'nobody' })
    expect(await bookPoll(p, '2031-06-05T10:00:00.000Z', everyone, hal.id, now)).toEqual({ ok: false, reason: 'nobody' })
    const two = await Promise.all([bookPoll(p, wed, everyone, hal.id, now), bookPoll(p, evening, everyone, hal.id, now)])
    expect(two.filter((r) => r.ok)).toHaveLength(1)
    expect(two.find((r) => !r.ok)).toEqual({ ok: false, reason: 'booked' })
  })

  it('is gone with its answers when it’s deleted', async () => {
    const id = await makePoll(hal.account, hal.id, details())
    await say(id, 'Ana', [tue])
    const p = await poll(id)
    await deletePoll(p)
    expect(await pollById(id)).toBeNull()
    expect((await sql`SELECT count(*)::int AS n FROM public.poll_votes WHERE poll_id = ${id}`)[0].n).toBe(0)
    expect((await sql`SELECT count(*)::int AS n FROM public.booking_pages WHERE id = ${p.page.id}`)[0].n).toBe(0)
  })
})
