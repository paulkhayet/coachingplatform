import postgres from 'postgres'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { adminDb } from '@/db/server'
import type { WeeklyWindow } from '@/db/schema'
import { readHosts } from '@/app/app/booking-pages/save'
import { moveAsHost } from '@/app/app/bookings/actions'
import { bookAction } from '@/app/b/[business]/[page]/actions'
import type { EmailMessage } from '@/lib/booking/emails'
import { ANYONE_ELSE, availableStarts, bookCall, bookingView, findPublicPage, guestTimes, listPublicPages, otherHosts, releaseMember, rescheduleBooking, timesToMoveTo } from '@/lib/booking/server'
import { DB_URL, as, createUser, resetDatabase } from './helpers'

// Hosts with settings of their own, guests choosing who they meet (D-150), and giving a booking to someone else (D-151).
// Nothing here may reach Google, or send email.
const outside = vi.hoisted(() => {
  process.env.GOOGLE_TOKEN_ENCRYPTION_KEY = 'A'.repeat(43) + '='
  return {
    createBookingEvent: vi.fn(), updateBookingEvent: vi.fn(), deleteBookingEvent: vi.fn(),
    busyTimes: vi.fn(async (..._args: unknown[]) => [] as { start: Date; end: Date }[]),
    sendEmail: vi.fn(async (..._args: unknown[]) => true), setCookie: vi.fn(), signedIn: vi.fn(),
  }
})
vi.mock('@/lib/google/calendar', async (original) => ({ ...(await original<object>()), createBookingEvent: outside.createBookingEvent, updateBookingEvent: outside.updateBookingEvent, deleteBookingEvent: outside.deleteBookingEvent, busyTimes: outside.busyTimes, recentBusyTimes: outside.busyTimes }))
vi.mock('@/lib/email/server', () => ({ isEmailConfigured: true, sendEmail: outside.sendEmail, deliverEmail: vi.fn(async () => 'sent') }))
vi.mock('next/headers', () => ({ headers: async () => new Headers(), cookies: async () => ({ set: outside.setCookie, getAll: () => [] }) }))

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/workspace', async (original) => ({ ...(await original<object>()), requireWorkspace: outside.signedIn }))

describe.skipIf(!DB_URL)('who hosts', () => {
  let sql: postgres.Sql
  const now = new Date('2031-06-02T08:00:00Z') // a Monday
  const [TUE, WED] = ['2031-06-03', '2031-06-04']
  let owner: string
  let biz: string
  type Member = { id: string; user: string; email: string }
  const team: Record<'Ann' | 'Ben' | 'Cat' | 'Dan', Member> = {} as never
  type Name = keyof typeof team
  const nameOf = (membership: unknown) => (Object.keys(team) as Name[]).find((n) => team[n].id === membership)
  const nine: WeeklyWindow[] = [{ day: 3, start: 9 * 60, end: 10 * 60 }]

  beforeAll(async () => {
    process.env.DATABASE_URL = DB_URL!
    sql = postgres(DB_URL!, { max: 1, onnotice: () => {} })
    await resetDatabase(sql)
    owner = await createUser(sql, 'olga@example.com', 'Olga Reyes')
    biz = await as(sql, owner, async (tx) => (await tx<{ id: string }[]>`SELECT public.create_business('Quartet', 'quartet', 'UTC') AS id`)[0].id)
    for (const name of ['Ann Able', 'Ben Bold', 'Cat Cole', 'Dan Dove']) {
      const email = `${name.split(' ')[0].toLowerCase()}@example.com`
      const user = await createUser(sql, email, name)
      const [m] = await sql`INSERT INTO public.memberships (business_id, user_id, role, coaches) VALUES (${biz}, ${user}, 'coach', true) RETURNING id`
      team[name.split(' ')[0] as Name] = { id: m.id, user, email }
    }
  })
  afterAll(async () => {
    await (adminDb() as unknown as { $client: postgres.Sql }).$client.end()
    await sql?.end()
  })
  beforeEach(() => { for (const f of Object.values(outside)) f.mockClear() })
  afterEach(async () => {
    await sql`DELETE FROM public.bookings WHERE business_id = ${biz}`
    await sql`DELETE FROM public.booking_pages WHERE business_id = ${biz}`
    await sql`DELETE FROM public.calendar_accounts`
    outside.createBookingEvent.mockReset()
    outside.busyTimes.mockReset().mockResolvedValue([])
  })

  type Own = { pool?: number; priority?: number; hours?: WeeklyWindow[]; place?: string; detail?: string }
  const page = async (over: Record<string, unknown> = {}, hosts: Partial<Record<Name, Own>> = {}) => {
    const row = { business_id: biz, slug: 'intro', title: 'Intro', duration_minutes: 30, location_type: 'in_person', location_detail: '1 High Street', min_notice_minutes: 0, window_days: 60, ...over }
    const [{ id }] = await sql`INSERT INTO public.booking_pages ${sql(row)} RETURNING id`
    for (const [name, own] of Object.entries(hosts) as [Name, Own][]) await sql`INSERT INTO public.booking_page_hosts (booking_page_id, business_id, membership_id, pool, priority, hours, location_type, location_detail, created_at)
      VALUES (${id}, ${biz}, ${team[name].id}, ${own.pool ?? null}, ${own.priority ?? 0}, ${own.hours ? sql.json(own.hours as never) : null}, ${own.place ?? null}, ${own.detail ?? null}, now() + ${`${Object.keys(team).indexOf(name)} seconds`}::interval)`
    return id as string
  }
  const pub = async (slug = 'intro') => (await findPublicPage('quartet', slug))!
  const input = (start: string, over: object = {}) => ({ start, name: 'Gus', email: 'gus@example.com', phone: '', notes: '', timezone: 'UTC', website: '', ...over }) as Parameters<typeof bookCall>[1]
  const book = async (start: string, extras: object = {}, over: object = {}) => {
    const r = await bookCall(await pub(), input(start, over), { answers: [], ...extras }, now)
    if (!r.ok) throw new Error(r.reason)
    return r.bookingId
  }
  const saved = async (id: string) => (await sql`SELECT * FROM public.bookings WHERE id = ${id}`)[0]
  const hosting = async (id: string) => (await sql`SELECT host_membership_id FROM public.bookings WHERE id = ${id} OR main_booking_id = ${id} ORDER BY main_booking_id NULLS FIRST`).map((r) => nameOf(r.host_membership_id)).sort()
  /** Puts something in someone's way. */
  const busy = (who: Name, start: string, minutes = 30) => sql`INSERT INTO public.bookings (business_id, host_membership_id, host_user_id, title, starts_at, ends_at, guest_name, guest_email, guest_timezone, location_type)
    VALUES (${biz}, ${team[who].id}, ${team[who].user}, 'Other', ${start}, ${start}::timestamptz + ${`${minutes} minutes`}::interval, 'Ivy', 'ivy@example.com', 'UTC', 'phone')`
  const times = async (day: string, hosts?: string[]) => (await availableStarts((await pub()).page, new Date(`${day}T00:00:00Z`), new Date(`${day}T23:00:00Z`), now, { hosts })).starts.map((d) => d.toISOString().slice(11, 16))
  const emailTo = (to: string) => outside.sendEmail.mock.calls.findLast((call) => call[0] === to)?.[1] as EmailMessage | undefined
  const emailed = () => outside.sendEmail.mock.calls.map((c) => c[0]).sort()

  describe('always there, or taking turns (D-150)', () => {
    it('needs whoever is always there, and one person from each pool', async () => {
      await page({ needs_everyone: true }, { Ann: {}, Ben: { pool: 1 }, Cat: { pool: 1 } })
      expect((await pub()).hostName).toBe('Ann Able and someone else from Quartet')
      expect(await times(WED)).toHaveLength(16)
      // One of the pool being busy changes nothing. Both, or Ann, does.
      await busy('Ben', `${WED}T09:00:00Z`, 60)
      await busy('Cat', `${WED}T09:30:00Z`, 60)
      await busy('Ann', `${WED}T11:00:00Z`)
      expect((await times(WED)).slice(0, 4)).toEqual(['09:00', '10:00', '10:30', '11:30'])
      expect(await hosting(await book(`${WED}T09:00:00Z`))).toEqual(['Ann', 'Cat'])
      expect(await hosting(await book(`${WED}T10:00:00Z`))).toEqual(['Ann', 'Ben'])
      expect(await bookCall(await pub(), input(`${WED}T09:30:00Z`), { answers: [] }, now)).toEqual({ ok: false, reason: 'taken' })
      expect(emailTo('gus@example.com')!.text).toContain('Ann Able and Ben Bold')
    })

    it('counts a booking once towards a guest’s most, however many people host it', async () => {
      await page({ needs_everyone: true }, { Ann: {}, Ben: {}, Cat: {} })
      for (const t of ['09:00', '10:00', '11:00']) await book(`${WED}T${t}:00Z`)
      expect(await bookCall(await pub(), input(`${WED}T12:00:00Z`), { answers: [] }, now)).toEqual({ ok: false, reason: 'limit' })
    })

    it('shares turns evenly, and picks from several pools', async () => {
      await page({ needs_everyone: true }, { Ann: { pool: 1 }, Ben: { pool: 1 }, Cat: { pool: 2 }, Dan: { pool: 2 } })
      expect((await pub()).hostName).toBe('2 people from Quartet')
      const met = [await hosting(await book(`${TUE}T09:00:00Z`)), await hosting(await book(`${WED}T09:00:00Z`))]
      expect(met.flat().sort()).toEqual(['Ann', 'Ben', 'Cat', 'Dan'])
      // At one time there's room for two sets of people, and no more.
      const all = await Promise.all(['a', 'b', 'c'].map((g) => pub().then((p) => bookCall(p, input('2031-06-05T09:00:00Z', { email: `${g}@example.com` }), { answers: [] }, now))))
      expect(all.filter((r) => r.ok)).toHaveLength(2)
    })

    it('offers nothing while the calendar of someone who’s always there can’t be read', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined)
      await page({ needs_everyone: true }, { Ann: {}, Ben: { pool: 1 }, Cat: { pool: 1 } })
      const connect = (who: Name) => sql`INSERT INTO public.calendar_accounts (provider, user_id, email, account_id, scopes, busy_calendar_ids, destination_calendar_id) VALUES ('google', ${team[who].user}, ${team[who].email}, ${who}, '{}', '{primary}', 'primary')`
      const look = async () => availableStarts((await pub()).page, new Date(`${WED}T00:00:00Z`), new Date(`${WED}T23:00:00Z`), now)
      await connect('Ben')
      outside.busyTimes.mockRejectedValue(new Error('Google is down'))
      // Cat can still take it.
      expect((await look()).starts).toHaveLength(16)
      expect(await hosting(await book(`${WED}T09:00:00Z`))).toEqual(['Ann', 'Cat'])
      await connect('Ann')
      expect(await look()).toMatchObject({ starts: [], calendarUnavailable: true })
      vi.mocked(console.error).mockRestore()
    })

    it('moves with the people who have it', async () => {
      await page({ needs_everyone: true }, { Ann: {}, Ben: { pool: 1 }, Cat: { pool: 1, priority: 1 } })
      const id = await book(`${WED}T09:00:00Z`)
      expect(await hosting(id)).toEqual(['Ann', 'Cat'])
      await busy('Cat', `${WED}T10:00:00Z`)
      expect(await rescheduleBooking(id, new Date(`${WED}T10:00:00Z`), now)).toEqual({ ok: false, reason: 'taken' })
      expect(await rescheduleBooking(id, new Date(`${WED}T11:00:00Z`), now)).toEqual({ ok: true })
      expect(await hosting(id)).toEqual(['Ann', 'Cat'])
    })
  })

  describe('priority (D-150)', () => {
    it('asks the highest one who’s free, however many they have', async () => {
      await page({}, { Ann: { priority: -1 }, Ben: { priority: 1 }, Cat: {} })
      const got: unknown[] = []
      for (const t of ['09:00', '09:30', '10:00']) got.push(...await hosting(await book(`${WED}T${t}:00Z`, {}, { email: `${t}@example.com` })))
      expect(got).toEqual(['Ben', 'Ben', 'Ben'])
      await busy('Ben', `${WED}T11:00:00Z`)
      expect(await hosting(await book(`${WED}T11:00:00Z`))).toEqual(['Cat'])
      await busy('Ben', `${WED}T12:00:00Z`)
      await busy('Cat', `${WED}T12:00:00Z`)
      expect(await hosting(await book(`${WED}T12:00:00Z`))).toEqual(['Ann'])
    })
  })

  describe('hours for each host (D-150)', () => {
    it('come before the event type’s own, for them and nobody else', async () => {
      await page({ hours: sql.json([{ day: 2, start: 600, end: 660 }, { day: 3, start: 600, end: 660 }]) }, { Ann: { hours: nine }, Ben: {} })
      expect(await times(WED)).toEqual(['09:00', '09:30', '10:00', '10:30'])
      expect(await times(TUE)).toEqual(['10:00', '10:30'])
      const id = await book(`${WED}T09:00:00Z`)
      expect(await hosting(id)).toEqual(['Ann'])
      // Moving keeps to them, for the guest and for the host's side.
      expect(await rescheduleBooking(id, new Date(`${WED}T10:00:00Z`), now)).toEqual({ ok: false, reason: 'taken' })
      const b = await saved(id)
      const moving = { id, businessId: biz, startsAt: b.starts_at, endsAt: b.ends_at, bookingPageId: b.booking_page_id, hostMembershipId: b.host_membership_id }
      expect(new Set((await timesToMoveTo(moving, now)).starts.map((s) => s.toISOString().slice(11, 16)))).toEqual(new Set(['09:00', '09:30']))
    })

    it('count when several host together too', async () => {
      await page({ needs_everyone: true }, { Ann: { hours: nine }, Ben: { pool: 1 }, Cat: { pool: 1 } })
      expect(await times(WED)).toEqual(['09:00', '09:30'])
      expect(await times(TUE)).toEqual([])
    })
  })

  describe('a place for each host (D-150)', () => {
    it('is where that host’s bookings are, and the guest is told which', async () => {
      await page({}, { Ann: { priority: 1, place: 'phone', detail: 'I’ll call you.' }, Ben: {} })
      const [called, met] = [await book(`${WED}T09:00:00Z`, {}, { phone: '555 010 0199' }), await book(`${WED}T09:00:00Z`)]
      expect(await saved(called)).toMatchObject({ location_type: 'phone', location_detail: 'I’ll call you.' })
      expect(await saved(met)).toMatchObject({ location_type: 'in_person', location_detail: '1 High Street' })
      const told = outside.sendEmail.mock.calls.filter((c) => c[0] === 'gus@example.com').map((c) => (c[1] as EmailMessage).text)
      expect(told[0]).toContain('I’ll call you.')
      expect(told[1]).toContain('1 High Street')
    })

    it('makes a Google Meet link only for whoever has one', async () => {
      await page({}, { Ann: { priority: 1, place: 'google_meet' }, Ben: {} })
      await sql`INSERT INTO public.calendar_accounts (provider, user_id, email, account_id, scopes, busy_calendar_ids, destination_calendar_id) VALUES ('google', ${team.Ann.user}, 'ann@example.com', 'ann', '{}', '{primary}', 'primary')`
      outside.createBookingEvent.mockResolvedValueOnce({ id: 'ev', meetUrl: 'https://meet.google.com/ann' })
      expect(await saved(await book(`${WED}T09:00:00Z`))).toMatchObject({ location_type: 'google_meet', location_detail: 'https://meet.google.com/ann' })
      expect(await saved(await book(`${WED}T09:00:00Z`))).toMatchObject({ location_type: 'in_person', location_detail: '1 High Street' })
      expect(outside.createBookingEvent).toHaveBeenCalledTimes(1)
    })

    it('holds for a group event, for everyone who joins it', async () => {
      await page({ places: 3 }, { Ann: { priority: 1, detail: '2 Low Road', place: 'in_person' }, Ben: {} })
      const ids = [await book(`${WED}T09:00:00Z`), await book(`${WED}T09:00:00Z`, {}, { email: 'ivy@example.com' })]
      for (const id of ids) expect(await saved(id)).toMatchObject({ location_detail: '2 Low Road' })
    })

    it('goes back to the event type’s when someone else takes over from them', async () => {
      const id = await page({}, { Ann: { priority: 1, place: 'in_person', detail: '2 Low Road' }, Ben: {}, Cat: { place: 'phone', detail: 'I’ll call you.' } })
      const [first, second] = [await book(`${WED}T09:00:00Z`), await book(`${WED}T10:00:00Z`)]
      const [leaving] = await sql`SELECT * FROM public.booking_page_hosts WHERE booking_page_id = ${id} AND membership_id = ${team.Ann.id}`
      await busy('Cat', `${WED}T09:00:00Z`)
      await busy('Ben', `${WED}T10:00:00Z`)
      await releaseMember(team.Ann.id, now, [team.Ben.id, team.Cat.id])
      expect(await hosting(first)).toEqual(['Ben'])
      expect(await saved(first)).toMatchObject({ location_type: 'in_person', location_detail: '1 High Street' })
      // Cat phones people, but nobody asked this guest for a number.
      expect(await hosting(second)).toEqual(['Cat'])
      expect(await saved(second)).toMatchObject({ location_type: 'in_person', location_detail: '1 High Street' })
      expect(leaving.location_detail).toBe('2 Low Road')
    })
  })

  describe('guests choosing who they meet (D-150)', () => {
    const form = (fields: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries({ name: 'Gus', email: 'gus@example.com', timezone: 'UTC', ...fields })) f.set(k, v); return f }

    it('books that person, at the times they’re free', async () => {
      await page({ guest_picks: true }, { Ann: { priority: 1 }, Ben: { hours: nine } })
      expect(await times(WED, [team.Ben.id])).toEqual(['09:00', '09:30'])
      expect(await hosting(await book(`${WED}T09:00:00Z`, { host: team.Ben.id }))).toEqual(['Ben'])
      // Ann is free then, but the guest asked for Ben.
      expect(await bookCall(await pub(), input(`${WED}T09:00:00Z`), { answers: [], host: team.Ben.id }, now)).toEqual({ ok: false, reason: 'taken' })
      expect(await bookCall(await pub(), input(`${WED}T12:00:00Z`), { answers: [], host: team.Ben.id }, now)).toEqual({ ok: false, reason: 'taken' })
      expect(await hosting(await book(`${WED}T12:00:00Z`))).toEqual(['Ann'])
    })

    it('can be offered in an email with one of them, at the times the page shows (D-168)', async () => {
      await page({ guest_picks: true, min_notice_minutes: 240, window_days: 3 }, { Ann: {}, Ben: { hours: nine } })
      await busy('Ann', `${TUE}T09:00:00Z`)
      const offered = async (who?: Name) => (await guestTimes((await pub()).page, who && team[who].id, now)).starts.map((d) => d.toISOString().slice(0, 16))
      expect(await offered('Ben')).toEqual([`${WED}T09:00`, `${WED}T09:30`])
      const [ann, anyone] = [await offered('Ann'), await offered()]
      // Guests need four hours' notice, and can book three days ahead.
      expect(ann[0]).toBe('2031-06-02T12:00')
      expect(ann.at(-1)! < '2031-06-05T08:01').toBe(true)
      expect(ann).not.toContain(`${TUE}T09:00`)
      expect(anyone).toEqual([...new Set([...ann, ...(await offered('Ben'))])].sort())
      expect(await offered('Cat')).toEqual([])
    })

    it('is only for the people on it, and only where the host allows it', async () => {
      const id = await page({ guest_picks: true }, { Ann: {}, Ben: {} })
      expect(await bookCall(await pub(), input(`${WED}T09:00:00Z`), { answers: [], host: team.Cat.id }, now)).toEqual({ ok: false, reason: 'taken' })
      await sql`UPDATE public.booking_pages SET guest_picks = false WHERE id = ${id}`
      expect(await bookCall(await pub(), input(`${WED}T09:00:00Z`), { answers: [], host: team.Ann.id }, now)).toEqual({ ok: false, reason: 'taken' })
    })

    it('goes by the name in the form, and says so when it’s nobody', async () => {
      await page({ guest_picks: true }, { Ann: { priority: 1 }, Ben: { place: 'phone', detail: 'I’ll call you.' } })
      // The next few weeks, because this goes by the real clock.
      const { starts } = await availableStarts((await pub()).page, new Date(), new Date(Date.now() + 14 * 86_400_000))
      const start = starts.at(-1)!.toISOString()
      const send = (fields: Record<string, string>) => bookAction('quartet', 'intro', true, {}, form({ start, ...fields }))
      expect(await send({ with: 'zed' })).toMatchObject({ taken: true, message: 'You can’t choose that person any more. Please choose again.' })
      // Ben calls people, so he needs a number. Ann doesn't, but whoever's free could be Ben.
      expect((await send({ with: 'ben-bold' })).errors).toEqual({ phone: 'Enter your phone number' })
      expect((await send({})).errors).toEqual({ phone: 'Enter your phone number' })
      const { booked } = await send({ with: 'ben-bold', phone: '555 010 0199' })
      expect(booked).toMatchObject({ hostName: 'Ben Bold', booking: { locationType: 'phone' } })
      expect((await send({ with: 'ann-able', email: 'ivy@example.com' })).booked).toMatchObject({ hostName: 'Ann Able', booking: { locationType: 'in_person' } })
    })

    it('can’t be turned on where it makes no sense', async () => {
      for (const over of [{ host_membership_id: team.Ann.id }, { needs_everyone: true }, { places: 5 }, { for_client_link: true, unlisted: true }]) await expect(page({ guest_picks: true, ...over })).rejects.toThrow('booking_pages_guest_picks')
    })

    it('lists the people on the business’s page', async () => {
      const a = await page({ guest_picks: true, title: 'Intro' }, { Ann: {}, Ben: {} })
      const b = await page({ guest_picks: true, title: 'Other', slug: 'other' }, { Ben: {}, Cat: {} })
      await page({ slug: 'plain', title: 'Plain' }, { Dan: {} })
      const people = async () => (await listPublicPages('quartet'))!.people.map((p) => [p.name, p.pages.length])
      expect(await people()).toEqual([['Ann Able', 1], ['Ben Bold', 2], ['Cat Cole', 1]])
      await sql`UPDATE public.booking_pages SET unlisted = true WHERE id = ${b}`
      expect(await people()).toEqual([['Ann Able', 1], ['Ben Bold', 1]])
      await sql`UPDATE public.booking_pages SET active = false WHERE id = ${a}`
      expect(await people()).toEqual([])
    })

    it('shows visitors the photos of the people they can choose, and nobody else’s', async () => {
      const id = await page({ guest_picks: true }, { Ann: {} })
      await page({ slug: 'plain' }, { Ben: {} })
      for (const who of ['Ann', 'Ben'] as const) {
        await sql`INSERT INTO storage.objects (bucket_id, name) VALUES ('profile-photos', ${`${team[who].user}/now.png`}), ('profile-photos', ${`${team[who].user}/old.png`})`
        await sql`UPDATE public.profiles SET avatar_path = ${`${team[who].user}/now.png`} WHERE id = ${team[who].user}`
      }
      const seen = async () => (await as(sql, null, (tx) => tx`SELECT name FROM storage.objects`)).map((r) => r.name)
      expect(await seen()).toEqual([`${team.Ann.user}/now.png`])
      await sql`UPDATE public.booking_pages SET active = false WHERE id = ${id}`
      expect(await seen()).toEqual([])
      await sql`UPDATE public.profiles SET avatar_path = null`
      await sql`DELETE FROM storage.objects`
    })
  })

  describe('giving a booking to someone else (D-151)', () => {
    const move = (id: string, at: string, to: string, note?: string) => rescheduleBooking(id, new Date(at), now, { userId: owner, to, note })

    it('keeps the time, and tells the guest once and both hosts', async () => {
      await page({}, { Ann: { priority: 1, place: 'in_person', detail: '2 Low Road' }, Ben: {}, Cat: {} })
      const id = await book(`${WED}T09:00:00Z`, { others: ['pal@example.com'] })
      outside.sendEmail.mockClear()
      expect(await move(id, `${WED}T09:00:00Z`, team.Ben.id, 'Ann is away')).toEqual({ ok: true })
      expect(await hosting(id)).toEqual(['Ben'])
      expect(await saved(id)).toMatchObject({ host_user_id: team.Ben.user, location_detail: '1 High Street', moves: 0, refund_cutoff_hours: 0 })
      expect(emailed()).toEqual(['ann@example.com', 'ben@example.com', 'gus@example.com', 'pal@example.com'])
      const guest = emailTo('gus@example.com')!
      expect(guest.subject).toBe('New host: Intro with Quartet')
      expect(guest.text).toContain('Ben Bold will meet you for your Intro with Quartet, instead of Ann Able. The time hasn’t changed.')
      expect(guest.text).toContain('Message from Quartet: “Ann is away”')
      expect(guest.text).toContain('How or where you’ll meet has changed, so check the details below.')
      expect(emailTo('ben@example.com')!.text).toContain('Ann Able had this booking, and it’s now yours.')
      expect(emailTo('ben@example.com')!.text).not.toContain('has left')
      expect(emailTo('ann@example.com')!.subject).toBe('Now with Ben Bold: Intro with Gus')
      // Ann is free again, and Ben isn't.
      expect(await times(WED, [team.Ann.id])).toContain('09:00')
      expect(await times(WED, [team.Ben.id])).not.toContain('09:00')
    })

    it('can change the time as well, in one email', async () => {
      await page({}, { Ann: { priority: 1 }, Ben: {} })
      const id = await book(`${WED}T09:00:00Z`)
      outside.sendEmail.mockClear()
      expect(await move(id, `${WED}T11:00:00Z`, team.Ben.id)).toEqual({ ok: true })
      expect(await saved(id)).toMatchObject({ starts_at: new Date(`${WED}T11:00:00Z`), ends_at: new Date(`${WED}T11:30:00Z`), moves: 1 })
      expect(emailed().filter((e) => e === 'gus@example.com')).toHaveLength(1)
      expect(emailTo('gus@example.com')!.subject).toBe('New time and host: Intro with Quartet')
      expect(emailTo('gus@example.com')!.text).toContain('has a new time, and Ben Bold will meet you instead of Ann Able.')
      expect(emailTo('gus@example.com')!.text).not.toContain('How or where')
      expect(emailTo('ben@example.com')!.text).toContain('it’s now yours, at a new time.')
    })

    it('can go to whoever else is free, by priority and then by turn', async () => {
      await page({}, { Ann: { priority: 1 }, Ben: { priority: -1 }, Cat: {} })
      const id = await book(`${WED}T09:00:00Z`)
      const b = await saved(id)
      const moving = { id, businessId: biz, startsAt: b.starts_at, endsAt: b.ends_at, bookingPageId: b.booking_page_id, hostMembershipId: b.host_membership_id }
      // Dan doesn't share this event type, so only he has to be asked for by name.
      expect((await otherHosts(moving)).map((p) => [p.name, p.inTurn])).toEqual([['Ben Bold', true], ['Cat Cole', true], ['Dan Dove', false], ['Olga Reyes', false]])
      expect((await timesToMoveTo(moving, now, undefined, ANYONE_ELSE)).starts[0]).toEqual(new Date('2031-06-02T09:00:00Z'))
      expect(await move(id, `${WED}T09:00:00Z`, ANYONE_ELSE)).toEqual({ ok: true })
      expect(await hosting(id)).toEqual(['Cat'])
      await busy('Ann', `${WED}T09:00:00Z`)
      expect(await move(id, `${WED}T09:00:00Z`, ANYONE_ELSE)).toEqual({ ok: true })
      expect(await hosting(id)).toEqual(['Ben'])
      expect(await move(id, `${WED}T09:00:00Z`, team.Dan.id)).toEqual({ ok: true })
      expect(await hosting(id)).toEqual(['Dan'])
    })

    it('makes a new meeting link, and takes the old one away', async () => {
      await page({ location_type: 'google_meet', location_detail: null }, { Ann: { priority: 1 }, Ben: {} })
      for (const who of ['Ann', 'Ben'] as const) await sql`INSERT INTO public.calendar_accounts (provider, user_id, email, account_id, scopes, busy_calendar_ids, destination_calendar_id) VALUES ('google', ${team[who].user}, ${team[who].email}, ${who}, '{}', '{primary}', 'primary')`
      outside.createBookingEvent.mockResolvedValueOnce({ id: 'ev-ann', meetUrl: 'https://meet.google.com/ann' }).mockResolvedValueOnce({ id: 'ev-ben', meetUrl: 'https://meet.google.com/ben' })
      const id = await book(`${WED}T09:00:00Z`)
      outside.sendEmail.mockClear()
      expect(await move(id, `${WED}T10:00:00Z`, team.Ben.id)).toEqual({ ok: true })
      expect(outside.deleteBookingEvent.mock.lastCall).toEqual([(await sql`SELECT id FROM public.calendar_accounts WHERE user_id = ${team.Ann.user}`)[0].id, 'primary', 'ev-ann', true])
      expect(await saved(id)).toMatchObject({ google_event_id: 'ev-ben', location_detail: 'https://meet.google.com/ben', host_user_id: team.Ben.user })
      const { text } = emailTo('gus@example.com')!
      expect(text).toContain('https://meet.google.com/ben')
      expect(text).toContain('Ann Able’s invitation is cancelled. Your booking is still on.')
    })

    it('says no when they’re busy, not on the team, or several host it together', async () => {
      await page({}, { Ann: { priority: 1 }, Ben: {} })
      const id = await book(`${WED}T09:00:00Z`)
      await busy('Ben', `${WED}T09:00:00Z`)
      expect(await move(id, `${WED}T09:00:00Z`, team.Ben.id)).toEqual({ ok: false, reason: 'taken' })
      // Before their hours.
      expect(await move(id, `${WED}T07:00:00Z`, team.Ben.id)).toEqual({ ok: false, reason: 'taken' })
      expect(await move(id, `${WED}T10:00:00Z`, '00000000-0000-4000-8000-000000000000')).toEqual({ ok: false, reason: 'taken' })
      expect(await hosting(id)).toEqual(['Ann'])
      await page({ slug: 'both', needs_everyone: true }, { Ann: {}, Ben: {} })
      const both = await bookCall(await pub('both'), input(`${WED}T13:00:00Z`), { answers: [] }, now)
      if (!both.ok) throw new Error(both.reason)
      expect(await move(both.bookingId, `${WED}T13:00:00Z`, team.Cat.id)).toEqual({ ok: false, reason: 'taken' })
      expect(await hosting(both.bookingId)).toEqual(['Ann', 'Ben'])
    })

    it('happens once when two people do it at the same moment', async () => {
      await page({}, { Ann: { priority: 1 }, Ben: {}, Cat: {} })
      const id = await book(`${WED}T09:00:00Z`)
      const results = await Promise.all([move(id, `${WED}T09:00:00Z`, team.Ben.id), move(id, `${WED}T09:00:00Z`, team.Cat.id)])
      expect(results.filter((r) => r.ok)).toHaveLength(1)
      expect((await bookingView(id))!.hostName).toMatch(/Ben Bold|Cat Cole/)
    })

    it('is for owners and administrators, whatever the form says', async () => {
      await page({ window_days: 60 }, { Ann: { priority: 1 }, Ben: {} })
      const { starts } = await availableStarts((await pub()).page, new Date(), new Date(Date.now() + 14 * 86_400_000))
      const start = starts.at(-1)!.toISOString()
      const r = await bookCall(await pub(), input(start), { answers: [] })
      if (!r.ok) throw new Error(r.reason)
      const send = (to: string) => { const f = new FormData(); f.set('start', start); f.set('to', to); return moveAsHost(r.bookingId, {}, f) }
      const as_ = (user: string, role: string) => outside.signedIn.mockResolvedValue({ user: { id: user }, workspaces: [{ businessId: biz, role }] })
      as_(team.Ann.user, 'coach')
      expect(await send(team.Ben.id)).toMatchObject({ message: 'Only an owner or an administrator can change who hosts this.' })
      as_(team.Cat.user, 'coach')
      expect(await send(team.Ben.id)).toMatchObject({ message: 'Only its host, an owner or an administrator can move this.' })
      as_(owner, 'owner')
      expect(await send('somebody')).toMatchObject({ message: 'Only an owner or an administrator can change who hosts this.' })
      expect(await hosting(r.bookingId)).toEqual(['Ann'])
      await expect(send(team.Ben.id)).rejects.toThrow('NEXT_REDIRECT')
      expect(await hosting(r.bookingId)).toEqual(['Ben'])
    })
  })

  describe('reading the form (D-150)', () => {
    const [A, B, C] = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333']
    const plain = { pool: null, priority: 0, hours: null, locationType: null, locationDetail: '' }
    const readForm = (mode: string, hosts: object[], over: Record<string, string> = {}, guestsChoose = true) => {
      const f = new FormData()
      for (const [k, v] of Object.entries({ hostMode: mode, hosts: JSON.stringify(hosts), ...over })) f.set(k, v)
      return readHosts(f, { options: [{ id: A, name: 'Ann' }, { id: B, name: 'Ben' }, { id: C, name: 'Cat' }] }, { guestsChoose })
    }

    it('keeps what each has of their own', async () => {
      const own = { priority: 1, hours: [{ day: 1, start: 540, end: 600 }], locationType: 'phone', locationDetail: 'I’ll call you.' }
      const { host } = await readForm('shared', [{ ...plain, ...own, id: A }, { ...plain, id: B, pool: 2 }, { ...plain, id: 'gone' }], { guestPicks: 'on' })
      expect(host).toMatchObject({ id: null, everyone: false, guestPicks: true, people: [{ id: A, pool: null, ...own }, { id: B, pool: null, locationType: null, locationDetail: null }] })
      expect(host!.people).toHaveLength(2)
      expect((await readForm('shared', [{ ...plain, id: A }], { guestPicks: 'on' }, false)).host).toMatchObject({ guestPicks: false })
    })

    it('needs at least two people at once when they host together', async () => {
      const { host } = await readForm('everyone', [{ ...plain, id: A }, { ...plain, id: B, pool: 1 }, { ...plain, id: C, pool: 1, locationType: 'phone' }], { guestPicks: 'on' })
      expect(host).toMatchObject({ everyone: true, guestPicks: false, people: [{ id: A, pool: null }, { id: B, pool: 1 }, { id: C, pool: 1, locationType: null }] })
      expect((await readForm('everyone', [{ ...plain, id: B, pool: 1 }, { ...plain, id: C, pool: 1 }])).error).toMatch(/^Choose someone who’s always there too/)
      expect((await readForm('everyone', [{ ...plain, id: A }])).error).toBe('Choose at least 2 people to host together.')
    })

    it('says whose settings are wrong', async () => {
      expect((await readForm('shared', [{ ...plain, id: B, hours: [] }])).error).toBe('Ben: choose at least one day.')
      expect((await readForm('shared', [])).error).toBe('Choose at least one person for the group.')
    })
  })
})
