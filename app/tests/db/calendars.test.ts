import postgres from 'postgres'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EmailMessage } from '@/lib/booking/emails'
import { bookCall, cancelBooking, findPublicPage, guestTimes, rescheduleBooking, retryCalendarChanges } from '@/lib/booking/server'
import { busyTimesOf, disconnectAccount } from '@/lib/calendars'
import { MAX_ACCOUNTS, accountsOf, markNeedsReconnect, saveAccount, saveCalendarChoices, withoutAccount, type CalendarAccount } from '@/lib/calendars/accounts'
import { calendarChoice, readChoice } from '@/lib/calendars/names'
import { decryptSecret } from '@/lib/crypto'
import { DB_URL, as, createUser, resetDatabase } from './helpers'

// Several calendar accounts for one person (D-177). Google itself is stood in for here.

const outside = vi.hoisted(() => {
  process.env.GOOGLE_TOKEN_ENCRYPTION_KEY = 'A'.repeat(43) + '='
  return {
    sendEmail: vi.fn(async (..._args: unknown[]) => true), revoke: vi.fn(async (..._args: unknown[]) => undefined),
    busyTimes: vi.fn(async (_account: string, _calendars: string[]) => [] as { start: Date; end: Date }[]),
    createBookingEvent: vi.fn(), updateBookingEvent: vi.fn(async (..._args: unknown[]) => true), deleteBookingEvent: vi.fn(async (..._args: unknown[]) => undefined),
  }
})
vi.mock('@/lib/google/calendar', async (original) => ({ ...(await original<object>()), busyTimes: outside.busyTimes, recentBusyTimes: outside.busyTimes, createBookingEvent: outside.createBookingEvent, updateBookingEvent: outside.updateBookingEvent, deleteBookingEvent: outside.deleteBookingEvent }))
vi.mock('@/lib/google/server', async (original) => ({ ...(await original<object>()), revokeToken: outside.revoke }))
vi.mock('@/lib/email/server', () => ({ isEmailConfigured: true, sendEmail: outside.sendEmail, deliverEmail: vi.fn(async () => 'sent') }))

describe.skipIf(!DB_URL)('calendar accounts (D-177)', () => {
  let sql: postgres.Sql
  let ada: { id: string; account: string }
  let old: { id: string; connection: Record<string, unknown>; booking: string }
  const now = new Date('2031-06-02T08:00:00Z') // a Monday
  const connect = (name: string, over: { userId?: string; token?: string } = {}) => saveAccount({ userId: over.userId ?? ada.id, provider: 'google', accountId: `g-${name}`, email: `${name}@example.com`, scopes: ['calendar'], refreshToken: over.token ?? `token-${name}`, mainCalendarId: 'primary' })
  const mine = async () => Object.fromEntries((await accountsOf(ada.id)).map((a) => [a.email.split('@')[0], a])) as Record<string, CalendarAccount>
  const page = async () => (await findPublicPage('ada', '30min'))!
  const book = async (start: string) => bookCall(await page(), { start, name: 'Gus Guest', email: `g${start.slice(8, 13)}@example.com`, phone: '', notes: '', timezone: 'UTC', website: '' }, { answers: [], others: [] } as never, now)
  const booked = async (start: string) => {
    const r = await book(start)
    if (!('bookingId' in r)) throw new Error(JSON.stringify(r))
    return r.bookingId as string
  }
  const saved = async (id: string) => (await sql`SELECT * FROM public.bookings WHERE id = ${id}`)[0]

  beforeAll(async () => {
    process.env.DATABASE_URL = DB_URL!
    sql = postgres(DB_URL!, { max: 1, onnotice: () => {} })
    const person = async (slug: string, name: string) => {
      const id = await createUser(sql, `${slug}@example.com`, name)
      return { id, account: await as(sql, id, async (tx) => (await tx<{ id: string }[]>`SELECT public.create_personal_account(${name}, ${slug}, 'UTC') AS id`)[0].id) }
    }
    await resetDatabase(sql, {
      // Someone who connected Google before there could be several.
      '0083_calendar_accounts': async () => {
        const p = await person('old', 'Olive Old')
        const [connection] = await sql`INSERT INTO public.google_calendar_connections (user_id, google_email, google_sub, scopes, busy_calendar_ids, destination_calendar_id, status, last_error) VALUES (${p.id}, 'olive@gmail.com', '123', '{a,b}', '{primary,team}', 'team', 'needs_reconnect', 'Gone') RETURNING *`
        await sql`INSERT INTO public.google_calendar_tokens (user_id, refresh_token_ciphertext) VALUES (${p.id}, 'v1.x.y.z')`
        const [m] = await sql`SELECT id FROM public.memberships WHERE user_id = ${p.id}`
        await sql`INSERT INTO public.membership_availability (membership_id, business_id, destination_calendar_id) VALUES (${m.id}, ${p.account}, 'work')`
        const [b] = await sql`INSERT INTO public.bookings (business_id, host_membership_id, host_user_id, title, starts_at, ends_at, guest_name, guest_email, guest_timezone, location_type, google_calendar_id, google_event_id)
          VALUES (${p.account}, ${m.id}, ${p.id}, 'Chat', '2031-06-04T10:00:00Z', '2031-06-04T10:30:00Z', 'Gus', 'gus@example.com', 'UTC', 'phone', 'team', 'ev-1') RETURNING id`
        old = { id: p.id, connection, booking: b.id }
      },
    })
    ada = await person('ada', 'Ada Lane')
  })
  beforeEach(async () => {
    vi.clearAllMocks()
    outside.busyTimes.mockImplementation(async () => [])
    let n = 0
    outside.createBookingEvent.mockImplementation(async (_a: string, _c: string, e: { meet: boolean }) => ({ id: `ev-${++n}`, meetUrl: e.meet ? 'https://meet.google.com/abc' : null }))
    await sql`DELETE FROM public.calendar_accounts WHERE user_id = ${ada.id}`
    await sql`DELETE FROM public.bookings WHERE host_user_id = ${ada.id}`
  })
  afterAll(async () => { await sql?.end() })

  it('carries over the Google Calendar people had, with everything they chose', async () => {
    const [a, ...more] = await accountsOf(old.id)
    expect(more).toEqual([])
    expect(a).toMatchObject({ provider: 'google', email: 'olive@gmail.com', accountId: '123', scopes: ['a', 'b'], busyCalendarIds: ['primary', 'team'], destinationCalendarId: 'team', status: 'needs_reconnect', lastError: 'Gone' })
    expect(await sql`SELECT refresh_token_ciphertext AS t FROM public.calendar_account_tokens WHERE calendar_account_id = ${a.id}`).toEqual([{ t: 'v1.x.y.z' }])
    expect(await saved(old.booking)).toMatchObject({ calendar_account_id: a.id, google_calendar_id: 'team', google_event_id: 'ev-1' })
    expect((await sql`SELECT o.destination_account_id AS a, o.destination_calendar_id AS c FROM public.membership_availability o JOIN public.memberships m ON m.id = o.membership_id WHERE m.user_id = ${old.id}`)[0]).toEqual({ a: a.id, c: 'work' })
    // What was there stays as it was.
    expect((await sql`SELECT * FROM public.google_calendar_connections WHERE user_id = ${old.id}`)[0]).toEqual(old.connection)
  })

  it('keeps them from everyone but the server', async () => {
    await connect('home')
    for (const who of [ada.id, null]) for (const table of ['calendar_accounts', 'calendar_account_tokens']) {
      await expect(as(sql, who, (tx) => tx.unsafe(`SELECT * FROM public.${table}`))).rejects.toThrow(/permission denied/)
      await expect(as(sql, who, (tx) => tx.unsafe(`DELETE FROM public.${table}`))).rejects.toThrow(/permission denied/)
    }
  })

  it('sends bookings to the first account, and stops at six', async () => {
    for (let i = 1; i <= MAX_ACCOUNTS; i++) expect(await connect(`a${i}`)).toBe('connected')
    const accounts = await accountsOf(ada.id)
    expect(accounts.map((a) => [a.email, a.destinationCalendarId, a.busyCalendarIds])).toEqual(accounts.map((a, i) => [a.email, i ? null : 'primary', ['primary']]))
    expect(await connect('a7')).toBe('full')
    // One that's there already can always be connected again, even at the limit.
    expect(await connect('a3', { token: 'newer' })).toBe('connected')
    expect(await accountsOf(ada.id)).toHaveLength(MAX_ACCOUNTS)
  })

  it('connects several at the same moment without going over, or choosing two for bookings', async () => {
    const all = await Promise.all(Array.from({ length: 8 }, (_, i) => connect(`b${i}`)))
    expect(all.filter((r) => r === 'connected')).toHaveLength(6)
    expect((await accountsOf(ada.id)).filter((a) => a.destinationCalendarId)).toHaveLength(1)
  })

  it('keeps an account’s choices when it’s connected again', async () => {
    await connect('home')
    await connect('work')
    const before = await mine()
    await saveCalendarChoices(ada.id, new Map([[before.home.id, ['x', 'y']], [before.work.id, []]]), { accountId: before.work.id, calendarId: 'team' })
    await markNeedsReconnect(before.home.id, 'Gone')
    expect((await mine()).home.status).toBe('needs_reconnect')
    expect((outside.sendEmail.mock.calls[0][1] as EmailMessage).text).toContain('home@example.com')
    // Told once.
    await markNeedsReconnect(before.home.id, 'Gone')
    expect(outside.sendEmail).toHaveBeenCalledTimes(1)

    await connect('home', { token: 'second' })
    const after = await mine()
    expect(after.home).toMatchObject({ id: before.home.id, status: 'active', lastError: null, busyCalendarIds: ['x', 'y'], destinationCalendarId: null })
    expect(after.work).toMatchObject({ busyCalendarIds: [], destinationCalendarId: 'team' })
    const [{ t }] = await sql`SELECT refresh_token_ciphertext AS t FROM public.calendar_account_tokens WHERE calendar_account_id = ${after.home.id}`
    expect(decryptSecret(t, process.env.GOOGLE_TOKEN_ENCRYPTION_KEY!)).toBe('second')
  })

  it('blocks what’s busy on any of them, and offers nothing when one can’t be read', async () => {
    await connect('home')
    await connect('work')
    const { home, work } = await mine()
    const hour = (h: number) => ({ start: new Date(`2031-06-04T${h}:00:00Z`), end: new Date(`2031-06-04T${h + 1}:00:00Z`) })
    outside.busyTimes.mockImplementation(async (account) => (account === home.id ? [hour(10)] : [hour(14)]))
    const offered = async () => {
      const { starts, calendarUnavailable } = await guestTimes((await page()).page, undefined, now)
      return { calendarUnavailable, wednesday: starts.filter((s) => s.toISOString().startsWith('2031-06-04')).map((s) => s.toISOString().slice(11, 16)) }
    }
    const { wednesday } = await offered()
    expect(wednesday).toContain('11:00')
    for (const taken of ['10:00', '10:30', '14:00', '14:30']) expect(wednesday).not.toContain(taken)
    expect(await book('2031-06-04T14:00:00.000Z')).not.toHaveProperty('bookingId')

    // The second one is out of reach, so nothing is free for certain.
    outside.busyTimes.mockImplementation(async (account) => { if (account === work.id) throw new Error('down'); return [] })
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    expect(await offered()).toEqual({ calendarUnavailable: true, wednesday: [] })
    expect(await book('2031-06-04T11:00:00.000Z')).not.toHaveProperty('bookingId')
    vi.mocked(console.error).mockRestore()

    // The same when it needs reconnecting, unless none of its calendars are checked.
    outside.busyTimes.mockImplementation(async () => [])
    await sql`UPDATE public.calendar_accounts SET status = 'needs_reconnect' WHERE id = ${work.id}`
    await expect(busyTimesOf(ada.id, now, new Date('2031-06-05T00:00:00Z'))).rejects.toThrow()
    await saveCalendarChoices(ada.id, new Map([[work.id, []]]), { accountId: home.id, calendarId: 'primary' })
    expect(await busyTimesOf(ada.id, now, new Date('2031-06-05T00:00:00Z'))).toEqual([])
    expect((await offered()).wednesday).toContain('11:00')
  })

  it('adds a booking to the chosen account, and moves and removes it there after the choice changes', async () => {
    await connect('home')
    await connect('work')
    const { home, work } = await mine()
    await saveCalendarChoices(ada.id, new Map(), { accountId: work.id, calendarId: 'team' })
    const id = await booked('2031-06-04T10:00:00.000Z')
    expect(outside.createBookingEvent.mock.calls.map((c) => c.slice(0, 2))).toEqual([[work.id, 'team']])
    expect(await saved(id)).toMatchObject({ calendar_account_id: work.id, google_calendar_id: 'team', google_event_id: 'ev-1' })

    await saveCalendarChoices(ada.id, new Map(), { accountId: home.id, calendarId: 'primary' })
    expect(await rescheduleBooking(id, new Date('2031-06-04T12:00:00Z'), now)).toMatchObject({ ok: true })
    expect(outside.updateBookingEvent.mock.lastCall!.slice(0, 3)).toEqual([work.id, 'team', 'ev-1'])
    await cancelBooking(id, 'guest', now)
    expect(outside.deleteBookingEvent.mock.lastCall!.slice(0, 3)).toEqual([work.id, 'team', 'ev-1'])
  })

  it('uses the calendar chosen for one business, and the usual one once that account is gone', async () => {
    await connect('home')
    await connect('work')
    const { work } = await mine()
    await sql`INSERT INTO public.membership_availability (membership_id, business_id, destination_account_id, destination_calendar_id) SELECT id, business_id, ${work.id}, 'clients' FROM public.memberships WHERE user_id = ${ada.id}
      ON CONFLICT (membership_id) DO UPDATE SET destination_account_id = excluded.destination_account_id, destination_calendar_id = excluded.destination_calendar_id`
    await booked('2031-06-04T10:00:00.000Z')
    expect(outside.createBookingEvent.mock.lastCall!.slice(0, 2)).toEqual([work.id, 'clients'])
    await disconnectAccount(work)
    await booked('2031-06-04T12:00:00.000Z')
    expect(outside.createBookingEvent.mock.lastCall!.slice(0, 2)).toEqual([(await mine()).home.id, 'primary'])
    await sql`DELETE FROM public.membership_availability`
  })

  it('moves bookings on to the next account when the one they went to is disconnected', async () => {
    await connect('home')
    await connect('work')
    const { home } = await mine()
    const id = await booked('2031-06-04T10:00:00.000Z')
    const cancelled = await booked('2031-06-04T11:00:00.000Z')
    await disconnectAccount(home)
    expect(outside.revoke).toHaveBeenCalledWith('token-home')
    const { work } = await mine()
    expect(work.destinationCalendarId).toBe('primary')

    // A booking on the old account that moves goes on the one they use now.
    expect(await rescheduleBooking(id, new Date('2031-06-04T13:00:00Z'), now)).toMatchObject({ ok: true })
    expect(outside.updateBookingEvent).not.toHaveBeenCalled()
    expect(await saved(id)).toMatchObject({ calendar_account_id: work.id, google_event_id: 'ev-3', calendar_retry_at: null })
    // One that's cancelled can't be taken off it, and they're told.
    await cancelBooking(cancelled, 'guest', now)
    expect(outside.deleteBookingEvent).not.toHaveBeenCalled()
    expect((await saved(cancelled)).calendar_sync_error).toContain('We couldn’t remove this booking from your calendar.')
    // Connecting the same account again finishes the job.
    await connect('home')
    expect(await retryCalendarChanges(new Date(Date.now() + 1000))).toEqual({ fixed: 1, failed: 0 })
    expect(outside.deleteBookingEvent.mock.lastCall!.slice(0, 3)).toEqual([home.id, 'primary', 'ev-2'])
  })

  it('waits for the account a booking goes to, even while another works', async () => {
    await connect('home')
    await connect('work')
    const { home, work } = await mine()
    await saveCalendarChoices(ada.id, new Map([[home.id, []]]), { accountId: home.id, calendarId: 'primary' })
    await sql`UPDATE public.calendar_accounts SET status = 'needs_reconnect' WHERE id = ${home.id}`
    const id = await booked('2031-06-04T10:00:00.000Z')
    expect(outside.createBookingEvent).not.toHaveBeenCalled()
    expect((await saved(id)).calendar_sync_error).toBe('We couldn’t add this booking to Google Calendar. We’ll keep trying.')
    await saveCalendarChoices(ada.id, new Map(), { accountId: work.id, calendarId: 'primary' })
    expect(await retryCalendarChanges(new Date(Date.now() + 3600_000))).toEqual({ fixed: 1, failed: 0 })
    expect(await saved(id)).toMatchObject({ calendar_account_id: work.id, calendar_sync_error: null })
  })

  it('never touches anyone else’s', async () => {
    const [theirs] = await accountsOf(old.id)
    await connect('home')
    await saveCalendarChoices(ada.id, new Map([[theirs.id, ['mine-now']]]), { accountId: theirs.id, calendarId: 'mine-now' })
    expect((await accountsOf(old.id))[0]).toMatchObject({ busyCalendarIds: ['primary', 'team'], destinationCalendarId: 'team' })
    expect(await withoutAccount((await sql`SELECT id FROM public.memberships WHERE user_id IN (${ada.id}, ${old.id})`).map((m) => m.id), 'google')).toEqual(['Olive Old'])
  })

  it('reads a calendar choice back whatever its ID looks like', () => {
    expect(readChoice(calendarChoice('abc', 'a b c@group.calendar.google.com'))).toEqual({ accountId: 'abc', calendarId: 'a b c@group.calendar.google.com' })
    for (const wrong of ['', 'abc', 'abc ', ' x']) expect(readChoice(wrong)).toBeNull()
  })
})
