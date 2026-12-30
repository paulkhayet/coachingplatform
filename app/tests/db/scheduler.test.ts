import { readFileSync } from 'node:fs'
import postgres from 'postgres'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { adminDb } from '@/db/server'
import type { EmailMessage } from '@/lib/booking/emails'
import { acceptRequest, afterConfirmed, answerUrl, availableStarts, availableStartsFor, bookCall, bookingIdFromToken, bookingView, cancelBooking, checkoutForRequest, clientLinkPage, closeRequest, confirmPaidCheckout, expireOldHolds, findPublicPage, groupStarts, guestCalendarFile, listPublicPages, manageUrl, movedLink, ownLimits, paymentAccount, releaseHold, releaseMember, requestFromLink, rescheduleBooking, retryCalendarChanges, retryZoomChanges, sendDueReminders, sendUnsentEmails, tellLapsedRequests, timesToBook, timesToMoveTo, upcomingByMember } from '@/lib/booking/server'
import { linkProblem, suggestLink } from '@/lib/booking/link-check'
import { bookingEventId } from '@/lib/google/calendar'
import { allow } from '@/lib/rate-limit'
import { getOrCreateConnectedAccount, getStripeAccount } from '@/lib/stripe/connect'
import { processStripeEvent } from '@/lib/stripe/events'
import type { Workspace } from '@/lib/workspace'
import { ZoomReconnectNeeded, saveZoomConnection } from '@/lib/zoom/server'
import { bookAction, bookOneOff } from '@/app/b/[business]/[page]/actions'
import { bookWithClientLink } from '@/app/c/[token]/actions'
import { bookedWith, changeClientLink, clientLink, clientLinkIdFromToken, clientLinksFor, clientLinkUrl, comingUpOn, isOver, lastDayOf, makeClientLink, sendClientLink, type ClientLinkDetails } from '@/lib/booking/client-links'
import { pagesInTheWay } from '@/lib/billing/server'
import { DB_URL, as, createUser, resetDatabase } from './helpers'

// The scheduler's server functions against a real database (D-087 on). Row-level security is in rls.test.ts.

// Nothing here may reach Google, or send email.
/** What the guest's browser sends along. */
const browser = vi.hoisted(() => ({ headers: {} as Record<string, string> }))
const outside = vi.hoisted(() => {
  process.env.GOOGLE_TOKEN_ENCRYPTION_KEY = 'A'.repeat(43) + '='
  return {
    createBookingEvent: vi.fn(), updateBookingEvent: vi.fn(), deleteBookingEvent: vi.fn(),
    createZoomMeeting: vi.fn(), updateZoomMeeting: vi.fn(), deleteZoomMeeting: vi.fn(),
    busyTimes: vi.fn(async (..._args: unknown[]) => [] as { start: Date; end: Date }[]),
    sendEmail: vi.fn(async (..._args: unknown[]) => true), deliverEmail: vi.fn(async (..._args: unknown[]) => 'sent'),
    checkout: vi.fn(async (..._args: unknown[]) => ({ id: 'cs_embed', url: 'https://checkout.stripe.com/c/pay/cs_embed' })), setCookie: vi.fn(), refund: vi.fn(),
    fee: vi.fn(async (..._args: unknown[]) => ({ amount: 45, amount_refunded: 0 })), returnFee: vi.fn(),
    newAccount: vi.fn(async (..._args: unknown[]) => ({ id: 'acct_live', details_submitted: false, charges_enabled: false, payouts_enabled: false })),
    openPage: vi.fn(async (..._args: unknown[]) => ({ status: 'open', payment_status: 'unpaid', url: 'https://checkout.stripe.com/c/pay/again' })), closePage: vi.fn(),
  }
})
vi.mock('@/lib/google/calendar', async (original) => ({ ...(await original<object>()), createBookingEvent: outside.createBookingEvent, updateBookingEvent: outside.updateBookingEvent, deleteBookingEvent: outside.deleteBookingEvent, busyTimes: outside.busyTimes, recentBusyTimes: outside.busyTimes }))
vi.mock('@/lib/zoom/server', async (original) => ({ ...(await original<object>()), createZoomMeeting: outside.createZoomMeeting, updateZoomMeeting: outside.updateZoomMeeting, deleteZoomMeeting: outside.deleteZoomMeeting }))
vi.mock('@/lib/email/server', () => ({ isEmailConfigured: true, sendEmail: outside.sendEmail, deliverEmail: outside.deliverEmail }))
/** Whether the site has Stripe’s live key (D-122). */
const site = vi.hoisted(() => ({ live: false }))
vi.mock('@/lib/stripe/server', async (original) => ({ ...(await original<object>()), get stripeLivemode() { return site.live }, stripe: () => ({ accounts: { create: outside.newAccount }, checkout: { sessions: { create: outside.checkout, retrieve: outside.openPage, expire: outside.closePage } }, refunds: { create: outside.refund }, applicationFees: { retrieve: outside.fee, createRefund: outside.returnFee } }) }))
vi.mock('next/headers', () => ({ headers: async () => new Headers(browser.headers), cookies: async () => ({ set: outside.setCookie }) }))

describe.skipIf(!DB_URL)('scheduler', () => {
  let sql: postgres.Sql
  beforeAll(async () => {
    process.env.DATABASE_URL = DB_URL!
    sql = postgres(DB_URL!, { max: 1, onnotice: () => {} })
    await resetDatabase(sql)
  })
  afterAll(async () => {
    await (adminDb() as unknown as { $client: postgres.Sql }).$client.end()
    await sql?.end()
  })
  beforeEach(() => { for (const f of Object.values(outside)) f.mockClear() })

  /** A person with their own link, and its ready-made 30-minute meeting. */
  async function person(name: string, zone = 'UTC') {
    const slug = name.toLowerCase().replace(/ /g, '-')
    const id = await createUser(sql, `${slug}@example.com`, name)
    const account = await as(sql, id, async (tx) => (await tx<{ id: string }[]>`SELECT public.create_personal_account(${name}, ${slug}, ${zone}) AS id`)[0].id)
    const [row] = await sql`SELECT id, slug, host_membership_id AS host FROM public.booking_pages WHERE business_id = ${account}`
    return { id, email: `${slug}@example.com`, slug, account, page: row.id as string, pageSlug: row.slug as string, host: row.host as string }
  }
  type Person = Awaited<ReturnType<typeof person>>
  const book = async (p: Person, start: string, over: { guest?: string; location?: string } = {}) => (await sql`INSERT INTO public.bookings (business_id, booking_page_id, host_membership_id, host_user_id, title, starts_at, ends_at, guest_name, guest_email, guest_timezone, location_type, created_at)
    VALUES (${p.account}, ${p.page}, ${p.host}, ${p.id}, 'Chat', ${start}, ${start}::timestamptz + interval '30 minutes', 'Gus', ${over.guest ?? 'gus@example.com'}, 'UTC', ${over.location ?? 'phone'}, '2031-06-01T08:00:00Z') RETURNING id`)[0].id as string
  const saved = async (id: string) => (await sql`SELECT * FROM public.bookings WHERE id = ${id}`)[0]
  const connectGoogle = (p: Person) => sql`INSERT INTO public.calendar_accounts (provider, user_id, email, account_id, scopes, busy_calendar_ids, destination_calendar_id)
    VALUES ('google', ${p.id}, ${p.email}, ${`g-${p.slug}`}, '{}', '{primary}', 'primary')`
  /** Their first calendar account, which is what the calendar calls are made for (D-177). */
  const accountOf = async (userId: string) => (await sql`SELECT id FROM public.calendar_accounts WHERE user_id = ${userId} ORDER BY created_at, id LIMIT 1`)[0].id as string
  const emailTo = (to: string) => outside.sendEmail.mock.calls.findLast((call) => call[0] === to)?.[1] as EmailMessage | undefined
  const now = new Date('2031-06-02T08:00:00Z') // a Monday

  describe('links that have been changed (D-099)', () => {
    let nia: Person
    beforeAll(async () => { nia = await person('Nia Old') })
    const rename = (slug: string, who = nia) => as(sql, who.id, (tx) => tx`UPDATE public.businesses SET slug = ${slug} WHERE id = ${who.account}`)
    const renamePage = (slug: string, id = nia.page) => as(sql, nia.id, (tx) => tx`UPDATE public.booking_pages SET slug = ${slug} WHERE id = ${id}`)

    it('sends people from the old address to the new one, and back again if it’s changed back', async () => {
      expect(await movedLink('nia-old', '30min')).toBeNull()
      await rename('nia-new')
      await renamePage('half-hour')
      expect(await movedLink('nia-old')).toEqual({ business: 'nia-new' })
      expect(await movedLink('nia-old', '30min')).toEqual({ business: 'nia-new', page: 'half-hour' })
      expect(await movedLink('nia-new', '30min')).toEqual({ business: 'nia-new', page: 'half-hour' })
      expect(await movedLink('nia-old', 'half-hour')).toEqual({ business: 'nia-new', page: 'half-hour' })
      expect(await movedLink('nia-new')).toBeNull()
      expect(await movedLink('nia-new', 'half-hour')).toBeNull()
      expect(await movedLink('nia-old', 'never-was')).toBeNull()
      await rename('nia-old')
      expect(await movedLink('nia-old')).toBeNull()
      expect(await movedLink('nia-new', '30min')).toEqual({ business: 'nia-old', page: 'half-hour' })
    })

    it('books someone who had the page open when its link changed', async () => {
      const [first] = (await availableStarts((await findPublicPage('nia-old', 'half-hour'))!.page, new Date(), new Date(Date.now() + 14 * 24 * 3600_000))).starts
      const form = new FormData()
      for (const [k, v] of Object.entries({ start: first.toISOString(), name: 'Gus', email: 'gus@example.com', timezone: 'UTC' })) form.set(k, v)
      await expect(bookAction('nia-new', '30min', false, {}, form)).rejects.toMatchObject({ digest: expect.stringMatching(/;\/nia-old\/half-hour\/booked\//) })
      await sql`DELETE FROM public.bookings WHERE business_id = ${nia.account}`
    })

    it('gives nobody else a link that still forwards, even at the same moment', async () => {
      const max = await person('Max Next')
      await expect(rename('nia-new', max)).rejects.toMatchObject({ code: '23505' })
      expect(await linkProblem('nia-new')).toContain('already taken')
      expect(await linkProblem('nia-new', nia.account)).toBeNull()
      expect(await suggestLink('Nia New')).toBe('nia-new-2')

      // Max asks for Nia's link while she's giving it up: he waits for her, and then still can't have it.
      const other = postgres(DB_URL!, { max: 1, onnotice: () => {} })
      try {
        let waiting: Promise<unknown> | undefined
        await other.begin(async (tx) => {
          await tx`UPDATE public.businesses SET slug = 'nia-third' WHERE id = ${nia.account}`
          waiting = rename('nia-old', max).then(() => 'taken', (error: { code?: string }) => error.code)
          await new Promise((resolve) => setTimeout(resolve, 200))
        })
        expect(await waiting).toBe('23505')
      } finally {
        await other.end()
      }
    })

    it('keeps the last 10 and lets the rest go', async () => {
      for (let i = 1; i <= 11; i++) await rename(`nia-move-${i}`)
      expect(await movedLink('nia-third')).toBeNull()
      expect(await linkProblem('nia-third')).toBeNull()
      expect(await movedLink('nia-move-1')).toEqual({ business: 'nia-move-11' })
    })

    it('lets another of their event types use an old link, and forwards to nothing that’s off', async () => {
      const [{ id: second }] = await sql`INSERT INTO public.booking_pages (business_id, host_membership_id, slug, title, duration_minutes) VALUES (${nia.account}, ${nia.host}, '30min', 'Another', 45) RETURNING id`
      expect(await movedLink('nia-move-11', '30min')).toBeNull()
      expect((await findPublicPage('nia-move-11', '30min'))!.page.id).toBe(second)
      await renamePage('forty-five', second)
      expect(await movedLink('nia-move-11', '30min')).toMatchObject({ page: 'forty-five' })
      await sql`UPDATE public.booking_pages SET active = false WHERE id = ${second}`
      expect(await movedLink('nia-move-11', '30min')).toBeNull()
    })

    it('is kept by the server alone', async () => {
      for (const table of ['old_business_links', 'old_page_links']) {
        await expect(as(sql, nia.id, (tx) => tx`SELECT * FROM ${sql(`public.${table}`)}`)).rejects.toThrow(/permission denied/)
        await expect(as(sql, nia.id, (tx) => tx`DELETE FROM ${sql(`public.${table}`)}`)).rejects.toThrow(/permission denied/)
      }
    })
  })

  describe('calendar files (D-087)', () => {
    let vera: Person
    beforeAll(async () => { vera = await person('Vera Lind') })
    const methods = () => Object.fromEntries(['gus@example.com', vera.email].map((to) => [to, /METHOD:(\w+)/.exec(emailTo(to)?.attachments?.[0]?.content ?? '')?.[1]]))

    it('sends the guest and host a file when there’s no Google Calendar, and keeps it up to date', async () => {
      const id = await book(vera, '2031-06-04T10:00:00Z')
      await afterConfirmed(id)
      expect((await saved(id)).guest_invite).toBe('file')
      expect(methods()).toEqual({ 'gus@example.com': 'REQUEST', [vera.email]: 'PUBLISH' })
      const first = emailTo('gus@example.com')!
      expect(first.attachments![0].content).toContain('DTSTART:20310604T100000Z')
      expect(first.text).toContain('open the attached file')
      // The guest's private link is theirs alone.
      expect(first.attachments![0].content).toContain('Reschedule or cancel')
      expect(emailTo(vera.email)!.attachments![0].content).not.toContain('Reschedule or cancel')

      expect(await rescheduleBooking(id, new Date('2031-06-05T11:00:00Z'), now)).toEqual({ ok: true })
      expect((await sql`SELECT moves FROM public.bookings WHERE id = ${id}`)[0].moves).toBe(1)
      expect(methods()).toEqual({ 'gus@example.com': 'REQUEST', [vera.email]: 'PUBLISH' })
      expect(emailTo('gus@example.com')!.attachments![0].content).toContain('DTSTART:20310605T110000Z')
      expect(await guestCalendarFile(id)).toContain('DTSTART:20310605T110000Z')

      await cancelBooking(id, 'guest', now)
      expect(methods()).toEqual({ 'gus@example.com': 'CANCEL', [vera.email]: 'CANCEL' })
      expect(await guestCalendarFile(id)).toBeNull()
    })

    it('leaves it to Google when Google invited the guest', async () => {
      await connectGoogle(vera)
      outside.createBookingEvent.mockResolvedValueOnce({ id: 'event-1', meetUrl: null })
      const id = await book(vera, '2031-06-04T12:00:00Z')
      await afterConfirmed(id)
      expect((await saved(id)).guest_invite).toBe('google')
      expect(outside.createBookingEvent.mock.lastCall![2]).toMatchObject({ attendees: [{ email: 'gus@example.com' }] })
      expect(emailTo('gus@example.com')!.attachments).toBeUndefined()
      expect(emailTo(vera.email)!.attachments).toBeUndefined()
      expect(emailTo('gus@example.com')!.text).not.toContain('attached')
      await cancelBooking(id, 'guest', now)
      expect(emailTo('gus@example.com')!.attachments).toBeUndefined()
    })

    it('doesn’t have Google invite someone who already got a file', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined)
      outside.createBookingEvent.mockRejectedValueOnce(new Error('Google is down'))
      const id = await book(vera, '2031-06-04T13:00:00Z', { location: 'google_meet' })
      await afterConfirmed(id)
      expect((await saved(id)).guest_invite).toBe('file')
      expect(emailTo('gus@example.com')!.attachments).toHaveLength(1)
      // Their calendar is due to get the booking from Google, so the host gets no file.
      expect(emailTo(vera.email)!.attachments).toBeUndefined()

      outside.createBookingEvent.mockResolvedValueOnce({ id: 'event-2', meetUrl: 'https://meet.google.com/abc-defg-hij' })
      expect(await rescheduleBooking(id, new Date('2031-06-05T13:00:00Z'), now)).toEqual({ ok: true })
      expect(outside.createBookingEvent.mock.lastCall![2]).toMatchObject({ attendees: [] })
      expect(emailTo('gus@example.com')!.attachments![0].content).toContain('LOCATION:https://meet.google.com/abc-defg-hij')
      vi.mocked(console.error).mockRestore()
    })
  })

  describe('moving a booking as the host (D-088)', () => {
    let hugo: Person
    let other: string
    beforeAll(async () => {
      hugo = await person('Hugo Berg')
      other = await createUser(sql, 'admin@example.com', 'Ada Min')
      await sql`UPDATE public.booking_pages SET min_notice_minutes = 2880, window_days = 5, buffer_after_minutes = 30 WHERE id = ${hugo.page}`
    })
    const get = async (id: string) => (await adminDb().query.bookings.findFirst({ where: (b, { eq }) => eq(b.id, id) }))!

    it('offers the host’s free hours, without the notice and window guests have', async () => {
      const id = await book(hugo, '2031-06-05T10:00:00Z')
      await book(hugo, '2031-06-02T12:00:00Z', { guest: 'ann@example.com' })
      const { starts } = await timesToMoveTo(await get(id), now)
      const iso = starts.map((s) => s.toISOString())
      expect(iso[0]).toBe('2031-06-02T09:00:00.000Z')
      expect(iso).toContain('2031-07-14T09:00:00.000Z')
      // Not its own time, not another booking, and not so close that the event type's buffer runs into it.
      expect(iso).not.toContain('2031-06-05T10:00:00.000Z')
      expect(iso).not.toContain('2031-06-02T12:00:00.000Z')
      expect(iso).not.toContain('2031-06-02T11:30:00.000Z')
      expect(iso).toContain('2031-06-02T11:00:00.000Z')
      await sql`DELETE FROM public.bookings WHERE business_id = ${hugo.account}`
    })

    it('tells the guest, with the message and an easy way out, and moves the calendar event', async () => {
      const id = await book(hugo, '2031-06-05T10:00:00Z')
      await connectGoogle(hugo)
      await sql`UPDATE public.bookings SET google_calendar_id = 'primary', google_event_id = 'event-h', guest_invite = 'google', payment_status = 'paid', price_cents = 4500 WHERE id = ${id}`
      expect(await rescheduleBooking(id, new Date('2031-06-02T09:00:00Z'), now, { userId: hugo.id, note: 'I have a clash' })).toEqual({ ok: true })
      expect(outside.updateBookingEvent.mock.lastCall!.slice(1)).toMatchObject(['primary', 'event-h', { start: new Date('2031-06-02T09:00:00Z'), end: new Date('2031-06-02T09:30:00Z') }])
      const { text } = emailTo('gus@example.com')!
      expect(text).toContain('Hugo Berg moved your Chat')
      expect(text).toContain('Message from Hugo Berg: “I have a clash”')
      expect(text).toContain('cancel for a full refund')
      // They moved it themselves, and their calendar already knows.
      expect(emailTo(hugo.email)).toBeUndefined()
      // It's now within the usual 24 hours, but the guest didn't choose that.
      expect((await saved(id)).refund_cutoff_hours).toBe(0)

      expect(await rescheduleBooking(id, new Date('2031-06-03T09:00:00Z'), now, { userId: other })).toEqual({ ok: true })
      expect(emailTo(hugo.email)!.text).toContain('This booking was moved to a new time.')
      await sql`DELETE FROM public.bookings WHERE id = ${id}`
      await sql`DELETE FROM public.calendar_accounts WHERE user_id = ${hugo.id}`
    })

    it('refuses times that are taken, over or outside their hours, and bookings that can’t move', async () => {
      const id = await book(hugo, '2031-06-05T10:00:00Z')
      await book(hugo, '2031-06-05T14:00:00Z', { guest: 'ann@example.com' })
      const move = (to: string, at = now) => rescheduleBooking(id, new Date(to), at, { userId: hugo.id })
      expect(await move('2031-06-05T14:00:00Z')).toEqual({ ok: false, reason: 'taken' })
      expect(await move('2031-06-05T22:00:00Z')).toEqual({ ok: false, reason: 'taken' })
      expect(await move('2031-06-01T10:00:00Z')).toEqual({ ok: false, reason: 'taken' })
      expect(await move('2031-06-06T10:00:00Z', new Date('2031-06-05T10:05:00Z'))).toEqual({ ok: false, reason: 'closed' })
      // Two people picking different times at once: one wins, and the other isn't told theirs worked.
      const both = await Promise.all([move('2031-06-04T09:00:00Z'), move('2031-06-04T11:00:00Z')])
      expect(both.filter((r) => r.ok)).toHaveLength(1)
      await cancelBooking(id, 'guest', now)
      expect(await move('2031-06-06T10:00:00Z')).toEqual({ ok: false, reason: 'closed' })
      expect(outside.sendEmail.mock.calls.filter((c) => (c[1] as EmailMessage).subject.startsWith('New time'))).toHaveLength(1)
    })
  })

  describe('hours for one date (D-089)', () => {
    let dana: Person
    let eve: Person
    beforeAll(async () => {
      dana = await person('Dana Ito', 'Asia/Tokyo')
      eve = await person('Eve Roy')
    })

    it('offers guests that date’s hours in place of the usual ones', async () => {
      // Saturday the 7th, 20:00 to 21:00 in Tokyo.
      await as(sql, dana.id, (tx) => tx`INSERT INTO public.availability_date_hours (user_id, date, hours) VALUES (${dana.id}, '2031-06-07', ${tx.json([{ start: 1200, end: 1260 }])})`)
      const { page } = (await findPublicPage(dana.slug, dana.pageSlug))!
      const on = async (from: string, to: string) => (await availableStarts(page, new Date(from), new Date(to), now)).starts.map((s) => s.toISOString())
      expect(await on('2031-06-07T00:00:00Z', '2031-06-08T00:00:00Z')).toEqual(['2031-06-07T11:00:00.000Z', '2031-06-07T11:30:00.000Z'])
      // Asking about the moment itself, as booking does, finds it too.
      expect(await on('2031-06-07T11:30:00Z', '2031-06-07T11:30:00Z')).toHaveLength(1)
      expect(await on('2031-06-09T00:00:00Z', '2031-06-09T08:00:00Z')).toHaveLength(16)
    })

    it('keeps them private, and refuses nonsense', async () => {
      expect(await as(sql, eve.id, (tx) => tx`SELECT date FROM public.availability_date_hours`)).toEqual([])
      expect(await as(sql, null, (tx) => tx`SELECT date FROM public.availability_date_hours`)).toEqual([])
      await expect(as(sql, eve.id, (tx) => tx`INSERT INTO public.availability_date_hours (user_id, date, hours) VALUES (${dana.id}, '2031-06-08', '[{"start":0,"end":60}]')`)).rejects.toThrow(/row-level security/)
      for (const hours of ['[]', '{}', '"x"']) {
        await expect(as(sql, eve.id, (tx) => tx`INSERT INTO public.availability_date_hours (user_id, date, hours) VALUES (${eve.id}, '2031-06-08', ${hours}::text::jsonb)`)).rejects.toThrow(/availability_date_hours_ranges/)
      }
    })
  })

  describe('daily limit (D-090)', () => {
    let hana: Person
    beforeAll(async () => {
      hana = await person('Hana Mori', 'America/Los_Angeles')
      await sql`UPDATE public.booking_pages SET max_per_day = 2, min_notice_minutes = 0 WHERE id = ${hana.page}`
    })
    const page = async () => (await findPublicPage(hana.slug, hana.pageSlug))!
    const guest = (start: string, email = `g${Math.random()}@example.com`) => ({ start, name: 'Gus', email, phone: '', notes: '', timezone: 'UTC', website: '' })
    const offered = async (day: string) => (await availableStarts((await page()).page, new Date(`${day}T12:00:00Z`), new Date(Date.parse(`${day}T12:00:00Z`) + 86_400_000 - 1), now)).starts.length

    it('gives out a day’s last place once, however many people ask at the same moment', async () => {
      const pub = await page()
      const results = await Promise.all(['16:00', '17:00', '18:00', '19:00', '20:00'].map((t) => bookCall(pub, guest(`2031-06-04T${t}:00Z`), { answers: [] }, now)))
      expect(results.filter((r) => r.ok)).toHaveLength(2)
      expect(results.filter((r) => !r.ok)).toEqual(Array(3).fill({ ok: false, reason: 'taken' }))
      // That day is closed; the next is open.
      expect([await offered('2031-06-04'), await offered('2031-06-05')]).toEqual([0, 16])
    })

    it('counts the host’s own days, and opens a day again when someone cancels', async () => {
      // 5 p.m. on the 6th in Los Angeles is already the 7th in UTC, but it's the same working day.
      await book(hana, '2031-06-06T16:00:00Z')
      const late = await book(hana, '2031-06-07T00:00:00Z')
      expect(await offered('2031-06-06')).toBe(0)
      await cancelBooking(late, 'guest', now)
      expect(await offered('2031-06-06')).toBe(15)
    })

    it('stops guests moving onto a full day, but lets them move within it, and the host go over', async () => {
      const [a] = await sql`SELECT id, starts_at FROM public.bookings WHERE booking_page_id = ${hana.page} AND starts_at BETWEEN '2031-06-04T12:00Z' AND '2031-06-05T06:00Z' AND status = 'confirmed' ORDER BY starts_at LIMIT 1`
      const other = await book(hana, '2031-06-09T16:00:00Z')
      expect(await rescheduleBooking(other, new Date('2031-06-04T22:00:00Z'), now)).toEqual({ ok: false, reason: 'taken' })
      expect(await rescheduleBooking(a.id, new Date('2031-06-04T22:00:00Z'), now)).toEqual({ ok: true })
      expect(await rescheduleBooking(other, new Date('2031-06-04T23:00:00Z'), now, { userId: hana.id })).toEqual({ ok: true })
    })
  })

  describe('weekly and monthly limits (D-160)', () => {
    const page = async (p: Person, slug = p.pageSlug) => (await findPublicPage(p.slug, slug))!
    const guest = (start: string) => ({ start, name: 'Gus', email: `g${Math.random()}@example.com`, phone: '', notes: '', timezone: 'UTC', website: '' })
    const offered = async (p: Person, day: string, slug?: string) => (await availableStarts((await page(p, slug)).page, new Date(`${day}T00:00:00Z`), new Date(`${day}T23:59:00Z`), now)).starts.length
    const tryAll = async (tries: [Person, string, string?][]) => (await Promise.all(tries.map(async ([p, start, slug]) => bookCall(await page(p, slug), guest(start), { answers: [] }, now)))).map((r) => (r.ok ? 'booked' : r.reason)).sort()

    it('closes a week once an event type has had its most, however many people ask at the same moment', async () => {
      const wen = await person('Wen Weekly')
      await sql`UPDATE public.booking_pages SET max_per_week = 2, min_notice_minutes = 0 WHERE id = ${wen.page}`
      expect(await tryAll(['03', '04', '05', '06'].map((d) => [wen, `2031-06-${d}T10:00:00Z`]))).toEqual(['booked', 'booked', 'taken', 'taken'])
      expect([await offered(wen, '2031-06-06'), await offered(wen, '2031-06-09')]).toEqual([0, 16])
      // A guest can move within a full week but not into one, and the host can go over.
      const [one] = await sql`SELECT id FROM public.bookings WHERE booking_page_id = ${wen.page} LIMIT 1`
      expect(await rescheduleBooking(one.id, new Date('2031-06-06T15:00:00Z'), now)).toEqual({ ok: true })
      const later = await book(wen, '2031-06-09T10:00:00Z')
      expect(await rescheduleBooking(later, new Date('2031-06-05T15:00:00Z'), now)).toEqual({ ok: false, reason: 'taken' })
      expect((await timesToBook((await page(wen)).page, undefined, now)).starts.some((s) => s.toISOString().startsWith('2031-06-05'))).toBe(true)
      expect(await bookCall(await page(wen), guest('2031-06-05T14:00:00Z'), { answers: [], addedBy: { userId: wen.id } }, now)).toMatchObject({ ok: true })
    })

    it('counts everything someone does towards their own limits, even in two places at once', async () => {
      const [moe, other] = [await person('Moe Monthly'), await person('Moe Elsewhere')]
      await sql`UPDATE public.booking_pages SET min_notice_minutes = 0 WHERE id IN (${moe.page}, ${other.page})`
      const [second] = await sql`INSERT INTO public.booking_pages (business_id, host_membership_id, title, slug, duration_minutes, location_type, location_detail, min_notice_minutes, active) VALUES (${moe.account}, ${moe.host}, 'Other', 'other', 30, 'phone', 'Call', 0, true) RETURNING id`
      await as(sql, moe.id, (tx) => tx`INSERT INTO public.availability_limits (user_id, max_per_month) VALUES (${moe.id}, 3)`)
      await book(moe, '2031-06-02T07:00:00Z')
      // Five guests, two event types, two places left in June. None of them clash with each other.
      expect(await tryAll([[moe, '2031-06-03T10:00:00Z'], [moe, '2031-06-04T10:00:00Z', 'other'], [moe, '2031-06-10T10:00:00Z'], [moe, '2031-06-11T10:00:00Z', 'other'], [moe, '2031-06-17T10:00:00Z']])).toEqual(['booked', 'booked', 'taken', 'taken', 'taken'])
      expect([await offered(moe, '2031-06-30'), await offered(moe, '2031-06-30', 'other'), await offered(moe, '2031-07-01')]).toEqual([0, 0, 16])
      expect((await ownLimits(moe.id, 'UTC', now, new Date('2031-07-02T00:00:00Z'), now)).full(new Date('2031-06-20T12:00:00Z'))).toBe(true)
      // One that's cancelled gives its place back.
      const [one] = await sql`SELECT id FROM public.bookings WHERE booking_page_id = ${second.id} OR booking_page_id = ${moe.page} ORDER BY starts_at DESC LIMIT 1`
      await cancelBooking(one.id, 'guest', now)
      expect(await offered(moe, '2031-06-30')).toBe(16)
      expect(await offered(other, '2031-06-30')).toBe(16)
    })

    it('counts a group event’s session once, and lets guests join one after the limit is reached', async () => {
      const gwen = await person('Gwen Groups')
      await sql`UPDATE public.booking_pages SET places = 3, min_notice_minutes = 0 WHERE id = ${gwen.page}`
      await sql`INSERT INTO public.availability_limits (user_id, max_per_week) VALUES (${gwen.id}, 1)`
      expect(await tryAll([[gwen, '2031-06-04T10:00:00Z']])).toEqual(['booked'])
      expect(await tryAll([[gwen, '2031-06-04T10:00:00Z'], [gwen, '2031-06-05T10:00:00Z']])).toEqual(['booked', 'taken'])
    })

    it('is private to each person', async () => {
      const [ida, eve] = [await person('Ida Limits'), await person('Eve Limits')]
      await as(sql, ida.id, (tx) => tx`INSERT INTO public.availability_limits (user_id, max_per_day) VALUES (${ida.id}, 4)`)
      expect(await as(sql, eve.id, (tx) => tx`SELECT * FROM public.availability_limits`)).toHaveLength(0)
      expect(await as(sql, eve.id, (tx) => tx`UPDATE public.availability_limits SET max_per_day = 1 RETURNING user_id`)).toHaveLength(0)
      await expect(as(sql, eve.id, (tx) => tx`INSERT INTO public.availability_limits (user_id, max_per_day) VALUES (${ida.id}, 1) ON CONFLICT (user_id) DO UPDATE SET max_per_day = 1`)).rejects.toMatchObject({ code: '42501' })
      await expect(as(sql, ida.id, (tx) => tx`UPDATE public.availability_limits SET max_per_week = 0`)).rejects.toMatchObject({ code: '23514' })
    })
  })

  it('only keeps secure pages for after booking (D-162)', async () => {
    const [aft, set] = [await person('Aft Er'), (p: Person, change: Record<string, unknown>) => as(sql, p.id, (tx) => tx`UPDATE public.booking_pages SET ${tx(change)} WHERE id = ${p.page} RETURNING id`)]
    const link = (url: string, label = 'Prepare') => sql.json([{ url, label }])
    expect(await set(aft, { after_url: 'https://example.com/thanks', after_links: link('https://example.com/prepare') })).toHaveLength(1)
    for (const url of ['http://example.com', 'javascript:alert(1)', 'https://exa mple.com', '']) {
      await expect(set(aft, { after_url: url })).rejects.toMatchObject({ code: '23514' })
      if (!url.includes(' ')) await expect(set(aft, { after_links: link(url) })).rejects.toMatchObject({ code: '23514' })
    }
    await expect(set(aft, { after_links: link('https://example.com', '') })).rejects.toMatchObject({ code: '23514' })
    await expect(set(aft, { after_links: sql.json(['https://example.com']) })).rejects.toMatchObject({ code: '23514' })
    await expect(set(aft, { after_links: sql.json(Array(4).fill({ url: 'https://example.com', label: 'Prepare' })) })).rejects.toMatchObject({ code: '23514' })
  })

  it('tells guests the cancellation policy they booked under, whatever it says later (D-161)', async () => {
    const pol = await person('Pol Icy')
    const policy = 'Please give a day’s notice.\nLate cancellations count as a session.'
    await sql`UPDATE public.booking_pages SET cancel_policy = ${policy}, min_notice_minutes = 0 WHERE id = ${pol.page}`
    const pub = (await findPublicPage(pol.slug, pol.pageSlug))!
    const result = await bookCall(pub, { start: '2031-06-04T10:00:00Z', name: 'Gus', email: 'gus-policy@example.com', phone: '', notes: '', timezone: 'UTC', website: '' }, { answers: [] }, now)
    if (!result.ok) throw new Error(result.reason)
    expect(emailTo('gus-policy@example.com')!.text).toContain(`Cancellation policy: ${policy}`)
    expect(emailTo(pol.email)!.text).not.toContain('Cancellation policy')
    await sql`UPDATE public.booking_pages SET cancel_policy = 'No changes at all.' WHERE id = ${pol.page}`
    expect((await saved(result.bookingId)).cancel_policy).toBe(policy)
    expect(await rescheduleBooking(result.bookingId, new Date('2031-06-05T10:00:00Z'), now)).toEqual({ ok: true })
    expect(emailTo('gus-policy@example.com')!.text).toContain('Please give a day’s notice.')
    await cancelBooking(result.bookingId, 'guest', now)
    expect(emailTo('gus-policy@example.com')!.text).not.toContain('Cancellation policy')
    await expect(sql`UPDATE public.booking_pages SET cancel_policy = ${'x'.repeat(601)} WHERE id = ${pol.page}`).rejects.toMatchObject({ code: '23514' })
  })

  it('keeps a guest’s phone number, and puts it in the host’s email and calendar (D-091)', async () => {
    const iris = await person('Iris Bell')
    await sql`UPDATE public.booking_pages SET location_type = 'phone', location_detail = 'I’ll call you.' WHERE id = ${iris.page}`
    await connectGoogle(iris)
    outside.createBookingEvent.mockResolvedValueOnce({ id: 'ev-iris', meetUrl: null })
    const pub = (await findPublicPage(iris.slug, iris.pageSlug))!
    const result = await bookCall(pub, { start: '2031-06-04T10:00:00Z', name: 'Gus', email: 'gus-phone@example.com', phone: '+1 (555) 010-0199', notes: '', timezone: 'UTC', website: '' }, { answers: [] }, now)
    expect(result.ok && (await saved(result.bookingId)).guest_phone).toBe('+1 (555) 010-0199')
    expect(emailTo(iris.email)!.text).toContain('Phone: +1 (555) 010-0199')
    expect(JSON.stringify(outside.createBookingEvent.mock.calls[0])).toContain('Phone: +1 (555) 010-0199')
  })

  describe('repairing Google Calendar in the background (D-092)', () => {
    let june: Person
    const down = () => new Error('Google is down')
    const later = (minutes: number) => new Date(now.getTime() + minutes * 60_000)
    const repair = async (id: string) => { const b = await saved(id); return { error: b.calendar_sync_error, attempts: b.calendar_attempts, due: b.calendar_retry_at !== null, event: b.google_event_id } }
    const settled = { error: null, attempts: 0, due: false }
    beforeAll(async () => {
      june = await person('June Park')
      await connectGoogle(june)
      // Earlier tests may have left some waiting.
      await sql`UPDATE public.bookings SET calendar_retry_at = NULL`
    })
    beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => undefined) })
    afterEach(() => { vi.mocked(console.error).mockRestore() })

    it('adds a booking Google missed, less and less often, and then sends its Meet link', async () => {
      outside.createBookingEvent.mockRejectedValueOnce(down())
      const id = await book(june, '2031-06-04T10:00:00Z', { location: 'google_meet' })
      await afterConfirmed(id)
      expect(await repair(id)).toEqual({ error: 'We couldn’t add this booking to Google Calendar. We’ll keep trying.', attempts: 1, due: true, event: null })

      outside.createBookingEvent.mockRejectedValueOnce(down())
      expect(await retryCalendarChanges(now)).toEqual({ fixed: 0, failed: 1 })
      expect(await repair(id)).toMatchObject({ attempts: 2, due: true })
      expect((await saved(id)).calendar_retry_at).toEqual(later(30))
      // Not due yet.
      expect(await retryCalendarChanges(later(29))).toEqual({ fixed: 0, failed: 0 })

      outside.sendEmail.mockClear()
      outside.createBookingEvent.mockResolvedValueOnce({ id: 'ev-1', meetUrl: 'https://meet.google.com/abc-defg-hij' })
      expect(await retryCalendarChanges(later(30))).toEqual({ fixed: 1, failed: 0 })
      expect(await repair(id)).toEqual({ ...settled, event: 'ev-1' })
      expect(outside.createBookingEvent.mock.lastCall![2]).toMatchObject({ attendees: [] })
      expect(emailTo('gus@example.com')).toMatchObject({ subject: expect.stringContaining('Your meeting link') })
      expect(emailTo('gus@example.com')!.text).toContain('https://meet.google.com/abc-defg-hij')
      expect(emailTo(june.email)!.text).toContain('you don’t need to send one')
      expect(await retryCalendarChanges(later(600))).toEqual({ fixed: 0, failed: 0 })
    })

    it('moves and removes events that Google missed, and adds back one the host deleted', async () => {
      outside.createBookingEvent.mockResolvedValueOnce({ id: 'ev-2', meetUrl: null })
      const id = await book(june, '2031-06-05T10:00:00Z')
      await afterConfirmed(id)

      outside.updateBookingEvent.mockRejectedValueOnce(down())
      await rescheduleBooking(id, new Date('2031-06-05T12:00:00Z'), now)
      expect(await repair(id)).toEqual({ error: 'We couldn’t move this booking in Google Calendar. We’ll keep trying.', attempts: 1, due: true, event: 'ev-2' })
      expect(await retryCalendarChanges(now)).toEqual({ fixed: 1, failed: 0 })
      expect(outside.updateBookingEvent.mock.lastCall!.slice(1)).toMatchObject(['primary', 'ev-2', { start: new Date('2031-06-05T12:00:00Z') }])
      expect(await repair(id)).toEqual({ ...settled, event: 'ev-2' })

      outside.updateBookingEvent.mockResolvedValueOnce(false)
      outside.createBookingEvent.mockResolvedValueOnce({ id: 'ev-3', meetUrl: null })
      await rescheduleBooking(id, new Date('2031-06-05T13:00:00Z'), now)
      expect(await repair(id)).toEqual({ ...settled, event: 'ev-3' })

      outside.deleteBookingEvent.mockRejectedValueOnce(down())
      await cancelBooking(id, 'guest', now)
      expect(await repair(id)).toMatchObject({ error: 'We couldn’t remove this booking from Google Calendar. We’ll keep trying.', due: true })
      expect(await retryCalendarChanges(now)).toEqual({ fixed: 1, failed: 0 })
      expect(outside.deleteBookingEvent.mock.calls.map((call) => call.slice(1, 3))).toEqual([['primary', 'ev-3'], ['primary', 'ev-3']])
    })

    it('clears up an event that was made without our hearing back, or while the guest was cancelling', async () => {
      outside.createBookingEvent.mockRejectedValueOnce(new Error('timed out'))
      const lost = await book(june, '2031-06-06T10:00:00Z')
      await afterConfirmed(lost)
      await cancelBooking(lost, 'guest', now)
      expect(outside.deleteBookingEvent.mock.lastCall!.slice(1, 3)).toEqual(['primary', bookingEventId(lost)])
      expect(await repair(lost)).toEqual({ ...settled, event: null })

      const quick = await book(june, '2031-06-06T11:00:00Z')
      outside.createBookingEvent.mockImplementationOnce(async () => { await cancelBooking(quick, 'guest', now); return { id: 'ev-4', meetUrl: null } })
      await afterConfirmed(quick)
      expect(await retryCalendarChanges(now)).toEqual({ fixed: 1, failed: 0 })
      expect(outside.deleteBookingEvent.mock.lastCall!.slice(1, 3)).toEqual(['primary', 'ev-4'])
    })

    it('waits while the host has to reconnect, and leaves bookings that are over', async () => {
      const id = await book(june, '2031-06-09T10:00:00Z')
      await sql`UPDATE public.calendar_accounts SET status = 'needs_reconnect' WHERE user_id = ${june.id}`
      await afterConfirmed(id)
      expect(await repair(id)).toMatchObject({ due: true, event: null })
      expect(await retryCalendarChanges(now)).toEqual({ fixed: 0, failed: 0 })
      await sql`UPDATE public.calendar_accounts SET status = 'active' WHERE user_id = ${june.id}`
      expect(await retryCalendarChanges(new Date('2031-06-09T10:30:00Z'))).toEqual({ fixed: 0, failed: 0 })
      expect(outside.createBookingEvent).not.toHaveBeenCalled()
      outside.createBookingEvent.mockResolvedValueOnce({ id: 'ev-5', meetUrl: null })
      expect(await retryCalendarChanges(now)).toEqual({ fixed: 1, failed: 0 })
    })
  })

  describe('repairing Zoom in the background (D-109)', () => {
    let zoe: Person
    const down = () => new Error('Zoom is down')
    const later = (minutes: number) => new Date(now.getTime() + minutes * 60_000)
    const repair = async (id: string) => { const b = await saved(id); return { error: b.meeting_error, attempts: b.zoom_attempts, due: b.zoom_retry_at !== null, meeting: b.zoom_meeting_id, link: b.location_detail } }
    const settled = { error: null, attempts: 0, due: false }
    const meeting = (id: string) => ({ id, joinUrl: `https://zoom.us/j/${id}` })
    const connectZoom = () => saveZoomConnection({ userId: zoe.id, zoomUserId: 'z-zoe', zoomEmail: zoe.email, tokens: { access_token: 'a', refresh_token: 'r', expires_in: 3600 } })
    const deleted = () => outside.deleteZoomMeeting.mock.calls.map((call) => call[1])
    beforeAll(async () => {
      zoe = await person('Zoe Zed')
      await connectZoom()
    })
    beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => undefined) })
    afterEach(async () => {
      vi.mocked(console.error).mockRestore()
      await sql`DELETE FROM public.bookings WHERE business_id = ${zoe.account}`
      await sql`DELETE FROM public.calendar_accounts WHERE user_id = ${zoe.id}`
      for (const f of [outside.createZoomMeeting, outside.updateZoomMeeting, outside.deleteZoomMeeting, outside.createBookingEvent, outside.updateBookingEvent]) f.mockReset()
    })

    it('makes a meeting Zoom missed, less and less often, then puts the link everywhere it belongs', async () => {
      await connectGoogle(zoe)
      outside.createBookingEvent.mockResolvedValueOnce({ id: 'ev-zoe', meetUrl: null })
      outside.createZoomMeeting.mockRejectedValueOnce(down())
      const id = await book(zoe, '2031-06-04T10:00:00Z', { location: 'zoom' })
      await afterConfirmed(id)
      expect(await repair(id)).toEqual({ error: 'Zoom couldn’t create a link yet. We’ll keep trying and email it to the guest, or you can send one yourself.', attempts: 1, due: true, meeting: null, link: null })
      expect(emailTo('gus@example.com')!.text).toContain('Zoe Zed will send you the meeting link.')

      outside.createZoomMeeting.mockRejectedValueOnce(down())
      expect(await retryZoomChanges(now)).toEqual({ fixed: 0, failed: 1 })
      expect((await saved(id)).zoom_retry_at).toEqual(later(30))
      expect(await retryZoomChanges(later(29))).toEqual({ fixed: 0, failed: 0 })

      outside.sendEmail.mockClear()
      outside.createZoomMeeting.mockResolvedValueOnce(meeting('81'))
      expect(await retryZoomChanges(later(30))).toEqual({ fixed: 1, failed: 0 })
      expect(await repair(id)).toEqual({ ...settled, meeting: '81', link: 'https://zoom.us/j/81' })
      expect(outside.updateBookingEvent.mock.lastCall!.slice(2)).toMatchObject(['ev-zoe', { location: 'https://zoom.us/j/81' }])
      expect(emailTo('gus@example.com')).toMatchObject({ subject: expect.stringContaining('Your meeting link'), text: expect.stringContaining('https://zoom.us/j/81') })
      expect(emailTo(zoe.email)!.text).toContain('This booking has its Zoom link now.')
      expect(outside.sendEmail).toHaveBeenCalledTimes(2)
      expect(await retryZoomChanges(later(600))).toEqual({ fixed: 0, failed: 0 })
    })

    it('moves and deletes meetings that Zoom missed, without emailing anyone again', async () => {
      outside.createZoomMeeting.mockResolvedValueOnce(meeting('82'))
      const id = await book(zoe, '2031-06-05T10:00:00Z', { location: 'zoom' })
      await afterConfirmed(id)
      outside.updateZoomMeeting.mockRejectedValueOnce(down())
      await rescheduleBooking(id, new Date('2031-06-05T12:00:00Z'), now)
      expect(await repair(id)).toMatchObject({ error: 'We couldn’t change the time in Zoom. We’ll keep trying. The link still works.', due: true, meeting: '82' })
      outside.sendEmail.mockClear()
      outside.updateZoomMeeting.mockResolvedValueOnce(true)
      expect(await retryZoomChanges(now)).toEqual({ fixed: 1, failed: 0 })
      expect(outside.updateZoomMeeting.mock.lastCall!.slice(1)).toMatchObject(['82', { start: new Date('2031-06-05T12:00:00Z') }])
      expect(await repair(id)).toEqual({ ...settled, meeting: '82', link: 'https://zoom.us/j/82' })
      expect(outside.sendEmail).not.toHaveBeenCalled()

      outside.deleteZoomMeeting.mockRejectedValueOnce(down())
      await cancelBooking(id, 'guest', now)
      expect(await repair(id)).toMatchObject({ due: true })
      outside.sendEmail.mockClear()
      expect(await retryZoomChanges(now)).toEqual({ fixed: 1, failed: 0 })
      expect(deleted()).toEqual(['82', '82'])
      expect(await repair(id)).toMatchObject(settled)
      expect(outside.sendEmail).not.toHaveBeenCalled()
    })

    it('replaces a meeting the host deleted in Zoom, so guests aren’t left with a dead link', async () => {
      outside.createZoomMeeting.mockResolvedValueOnce(meeting('83'))
      const id = await book(zoe, '2031-06-05T10:00:00Z', { location: 'zoom' })
      await afterConfirmed(id)
      outside.sendEmail.mockClear()
      outside.updateZoomMeeting.mockResolvedValueOnce(false)
      outside.createZoomMeeting.mockResolvedValueOnce(meeting('84'))
      await rescheduleBooking(id, new Date('2031-06-05T13:00:00Z'), now)
      expect(await repair(id)).toEqual({ ...settled, meeting: '84', link: 'https://zoom.us/j/84' })
      const told = outside.sendEmail.mock.calls.filter((c) => c[0] === 'gus@example.com').map((c) => (c[1] as EmailMessage).text)
      expect(told).toHaveLength(1)
      expect(told[0]).toContain('https://zoom.us/j/84')
      expect(told[0]).not.toContain('https://zoom.us/j/83')
    })

    it('gives a booking that’s moved while it waits its link straight away', async () => {
      outside.createZoomMeeting.mockRejectedValueOnce(down()).mockResolvedValueOnce(meeting('85'))
      const id = await book(zoe, '2031-06-05T10:00:00Z', { location: 'zoom' })
      await afterConfirmed(id)
      await rescheduleBooking(id, new Date('2031-06-05T14:00:00Z'), now)
      expect(await repair(id)).toEqual({ ...settled, meeting: '85', link: 'https://zoom.us/j/85' })
      expect(emailTo('gus@example.com')!.text).toContain('https://zoom.us/j/85')
    })

    it('clears up a meeting made while the guest was cancelling, or for a group nobody is left in', async () => {
      const quick = await book(zoe, '2031-06-06T11:00:00Z', { location: 'zoom' })
      outside.createZoomMeeting.mockImplementationOnce(async () => { await cancelBooking(quick, 'guest', now); return meeting('86') })
      await afterConfirmed(quick)
      expect(await retryZoomChanges(now)).toEqual({ fixed: 1, failed: 0 })
      expect(deleted()).toEqual(['86'])

      // The last guest's place can go without us being the ones to end it, like when an account is deleted.
      await sql`UPDATE public.booking_pages SET places = 3, location_type = 'zoom', min_notice_minutes = 0, window_days = 60 WHERE id = ${zoe.page}`
      outside.createZoomMeeting.mockResolvedValueOnce(meeting('87'))
      const place = await bookCall((await findPublicPage(zoe.slug, zoe.pageSlug))!, { start: '2031-06-06T12:00:00Z', name: 'Gus', email: 'gus@example.com', phone: '', notes: '', timezone: 'UTC', website: '' }, { answers: [] }, now)
      if (!place.ok) throw new Error(place.reason)
      expect(await saved(place.bookingId)).toMatchObject({ location_detail: 'https://zoom.us/j/87', zoom_meeting_id: null })
      await sql`UPDATE public.bookings SET status = 'cancelled', cancelled_by = 'guest', cancelled_at = now() WHERE id = ${place.bookingId}`
      expect(await retryZoomChanges(now)).toEqual({ fixed: 1, failed: 0 })
      expect(deleted()).toEqual(['86', '87'])
      await sql`UPDATE public.booking_pages SET places = NULL WHERE id = ${zoe.page}`
    })

    it('waits while the host has to reconnect, and leaves alone bookings that are over and people without Zoom', async () => {
      outside.createZoomMeeting.mockImplementationOnce(async () => {
        await sql`UPDATE public.zoom_connections SET status = 'needs_reconnect' WHERE user_id = ${zoe.id}`
        throw new ZoomReconnectNeeded('expired')
      })
      const id = await book(zoe, '2031-06-09T10:00:00Z', { location: 'zoom' })
      await afterConfirmed(id)
      expect(await repair(id)).toMatchObject({ error: expect.stringContaining('Zoom needs reconnecting'), due: true })
      await sql`UPDATE public.bookings SET zoom_retry_at = '2031-06-09T09:00:00Z' WHERE id = ${id}`
      expect(await retryZoomChanges(new Date('2031-06-09T09:30:00Z'))).toEqual({ fixed: 0, failed: 0 })
      // Reconnecting makes it due straight away.
      await connectZoom()
      expect(await retryZoomChanges(new Date('2031-06-09T10:30:00Z'))).toEqual({ fixed: 0, failed: 0 })
      outside.createZoomMeeting.mockResolvedValueOnce(meeting('88'))
      expect(await retryZoomChanges(now)).toEqual({ fixed: 1, failed: 0 })
      expect(await repair(id)).toMatchObject({ meeting: '88' })

      await sql`DELETE FROM public.zoom_connections WHERE user_id = ${zoe.id}`
      outside.createZoomMeeting.mockRejectedValueOnce(new ZoomReconnectNeeded('No stored token'))
      const never = await book(zoe, '2031-06-10T10:00:00Z', { location: 'zoom' })
      await afterConfirmed(never)
      expect(await repair(never)).toEqual({ ...settled, error: 'No Zoom link, because Zoom isn’t connected. Send the guest a link yourself.', meeting: null, link: null })
    })
  })

  describe('handing over a leaving member’s bookings (D-094)', () => {
    let olga: Person
    let biz: string
    let page: string
    const member: Record<string, { id: string; user: string; email: string }> = {}
    beforeAll(async () => {
      olga = await person('Olga Reyes')
      biz = await as(sql, olga.id, async (tx) => (await tx<{ id: string }[]>`SELECT public.create_business('Reyes Group', 'reyes-group') AS id`)[0].id)
      await sql`UPDATE public.businesses SET timezone = 'UTC' WHERE id = ${biz}`
      const join = async (name: string) => {
        const p = await person(name)
        const [m] = await sql`INSERT INTO public.memberships (business_id, user_id, role, coaches) VALUES (${biz}, ${p.id}, 'coach', true) RETURNING id`
        member[name.split(' ')[0]] = { id: m.id, user: p.id, email: p.email }
      }
      for (const name of ['Lea Vance', 'Finn Ode', 'Gia Moss']) await join(name)
      page = (await sql`INSERT INTO public.booking_pages (business_id, slug, title, duration_minutes, location_type) VALUES (${biz}, 'group', 'Group intro', 30, 'phone') RETURNING id`)[0].id
      for (const m of [member.Lea, member.Gia]) await sql`INSERT INTO public.booking_page_hosts (booking_page_id, business_id, membership_id) VALUES (${page}, ${biz}, ${m.id})`
    })
    const team = async (who: string, start: string, over: { page?: string | null; location?: string; detail?: string } = {}) => (await sql`INSERT INTO public.bookings (business_id, booking_page_id, host_membership_id, host_user_id, title, starts_at, ends_at, guest_name, guest_email, guest_timezone, location_type, location_detail, refund_cutoff_hours)
      VALUES (${biz}, ${over.page ?? null}, ${member[who].id}, ${member[who].user}, 'Group intro', ${start}, ${start}::timestamptz + interval '30 minutes', 'Gus', 'gus@example.com', 'UTC', ${over.location ?? 'phone'}, ${over.detail ?? null}, 24) RETURNING id`)[0].id as string
    const hostOf = async (id: string) => { const b = await saved(id); return b.status === 'cancelled' ? 'cancelled' : Object.keys(member).find((m) => member[m].id === b.host_membership_id && member[m].user === b.host_user_id) }

    it('tells a host when their owner or administrator cancels their booking, and not when they do it themselves (D-109)', async () => {
      const id = await team('Lea', '2031-06-04T09:00:00Z', { page })
      expect(await cancelBooking(id, 'business', now, 'Sorry', olga.id)).toMatchObject({ ok: true })
      const told = emailTo(member.Lea.email)!
      expect(told.subject).toBe('Cancelled: Group intro with Gus')
      expect(told.text).toContain('Someone at Reyes Group cancelled this booking, and we’ve told Gus.')
      expect(emailTo('gus@example.com')!.text).toContain('Sorry')
      expect(emailTo(olga.email)).toBeUndefined()

      outside.sendEmail.mockClear()
      const own = await team('Lea', '2031-06-04T09:00:00Z', { page })
      await cancelBooking(own, 'business', now, undefined, member.Lea.user)
      expect(outside.sendEmail.mock.calls.map((c) => c[0])).toEqual(['gus@example.com'])
      await sql`DELETE FROM public.bookings WHERE id IN (${id}, ${own})`
    })

    it('gives each booking to someone free, its own group first, and cancels what nobody can take', async () => {
      const grouped = await team('Lea', '2031-06-04T10:00:00Z', { page })
      const busy = await team('Lea', '2031-06-04T11:00:00Z', { page })
      const early = await team('Lea', '2031-06-04T05:00:00Z')
      const past = await team('Lea', '2031-06-01T10:00:00Z')
      await team('Gia', '2031-06-04T11:00:00Z')
      expect(await upcomingByMember(biz, now)).toEqual(new Map([[member.Lea.id, 3], [member.Gia.id, 1]]))
      const result = await releaseMember(member.Lea.id, now, [member.Finn.id, member.Gia.id])
      // Gia is in the group, so she’s asked first even though Finn has fewer.
      expect(await hostOf(grouped)).toBe('Gia')
      expect(await hostOf(busy)).toBe('Finn')
      // Outside everyone's hours.
      expect(await hostOf(early)).toBe('cancelled')
      expect(await hostOf(past)).toBe('Lea')
      expect(result).toEqual({ cancelled: 1, withoutThem: 0, handed: new Map([[member.Gia.id, 1], [member.Finn.id, 1]]), total: 3 })
      // The guest didn't choose the new host, so they can always cancel for a full refund.
      expect((await saved(grouped)).refund_cutoff_hours).toBe(0)

      const told = outside.sendEmail.mock.calls.filter((c) => c[0] === 'gus@example.com').map((c) => c[1] as EmailMessage)
      expect(told.map((m) => m.subject.split(':')[0]).sort()).toEqual(['Cancelled', 'New host', 'New host'])
      const text = told.find((m) => m.text.includes('Gia Moss will meet you instead'))!.text
      expect(text).toContain('Lea Vance can’t make your Group intro with Reyes Group')
      expect(text).toContain('The time hasn’t changed.')
      expect(emailTo(member.Finn.email)!.text).toContain('Lea Vance has left Reyes Group, so this booking is now yours.')
      expect(emailTo(member.Lea.email)).toBeUndefined()
      await sql`DELETE FROM public.bookings WHERE business_id = ${biz}`
    })

    it('moves the calendar event and makes a new link', async () => {
      for (const m of [member.Lea, member.Finn]) await sql`INSERT INTO public.calendar_accounts (provider, user_id, email, account_id, scopes, busy_calendar_ids, destination_calendar_id) VALUES ('google', ${m.user}, ${m.email}, ${m.id}, '{}', '{primary}', 'primary')`
      const id = await team('Lea', '2031-06-05T10:00:00Z', { location: 'google_meet', detail: 'https://meet.google.com/old-link-old' })
      await sql`UPDATE public.bookings SET google_calendar_id = 'primary', google_event_id = 'ev-lea', guest_invite = 'google' WHERE id = ${id}`
      outside.createBookingEvent.mockResolvedValueOnce({ id: 'ev-finn', meetUrl: 'https://meet.google.com/new-link-new' })
      expect(await releaseMember(member.Lea.id, now, [member.Finn.id])).toMatchObject({ cancelled: 0 })
      expect(outside.deleteBookingEvent.mock.lastCall).toEqual([await accountOf(member.Lea.user), 'primary', 'ev-lea', true])
      expect(outside.createBookingEvent.mock.lastCall![0]).toBe(await accountOf(member.Finn.user))
      expect(await saved(id)).toMatchObject({ host_user_id: member.Finn.user, google_event_id: 'ev-finn', location_detail: 'https://meet.google.com/new-link-new', guest_invite: 'google' })
      const { text } = emailTo('gus@example.com')!
      expect(text).toContain('https://meet.google.com/new-link-new')
      expect(text).toContain('Your booking is still on.')
    })

    it('cancels everything when nobody was chosen', async () => {
      const id = await team('Lea', '2031-06-06T10:00:00Z')
      expect(await releaseMember(member.Lea.id, now)).toMatchObject({ cancelled: 1, handed: new Map() })
      expect(await hostOf(id)).toBe('cancelled')
    })
  })

  describe('meetings that need everyone (D-095)', () => {
    let owner: Person
    let biz: string
    let page: string
    type Member = { id: string; user: string; email: string; person: Person }
    const team: Member[] = []
    const pub = async () => (await findPublicPage('trio', 'panel'))!
    const rows = async (id: string) => (await sql`SELECT b.*, p.full_name AS host FROM public.bookings b JOIN public.profiles p ON p.id = b.host_user_id WHERE b.id = ${id} OR b.main_booking_id = ${id} ORDER BY b.main_booking_id NULLS FIRST, p.full_name`) as unknown as (Record<string, unknown> & { host: string; status: string; starts_at: Date; location_detail: string; google_event_id: string; main_booking_id: string | null })[]
    const input = (start: string, email = 'gus@example.com') => ({ start, name: 'Gus', email, phone: '', notes: '', timezone: 'UTC' }) as Parameters<typeof bookCall>[1]
    const bookPanel = async (start: string, email?: string) => bookCall(await pub(), input(start, email), { answers: [] }, now)
    const booked = async (start: string, email?: string) => { const r = await bookPanel(start, email); if (!r.ok) throw new Error(r.reason); return r.bookingId }
    const times = async (from: string, to: string) => (await availableStarts((await pub()).page, new Date(from), new Date(to), now)).starts.map((d) => d.toISOString().slice(11, 16))
    const subjects = () => outside.sendEmail.mock.calls.map((c) => [c[0], (c[1] as EmailMessage).subject.split(':')[0]]).sort()

    beforeAll(async () => {
      owner = await person('Ora Quinn')
      biz = await as(sql, owner.id, async (tx) => (await tx<{ id: string }[]>`SELECT public.create_business('Trio', 'trio') AS id`)[0].id)
      await sql`UPDATE public.businesses SET timezone = 'UTC' WHERE id = ${biz}`
      page = (await sql`INSERT INTO public.booking_pages (business_id, slug, title, duration_minutes, location_type, needs_everyone, min_notice_minutes, window_days) VALUES (${biz}, 'panel', 'Panel', 30, 'google_meet', true, 0, 60) RETURNING id`)[0].id
      for (const name of ['Ann Able', 'Ben Bold', 'Cat Cole']) {
        const p = await person(name)
        const [m] = await sql`INSERT INTO public.memberships (business_id, user_id, role, coaches) VALUES (${biz}, ${p.id}, 'coach', true) RETURNING id`
        await sql`INSERT INTO public.booking_page_hosts (booking_page_id, business_id, membership_id) VALUES (${page}, ${biz}, ${m.id})`
        team.push({ id: m.id, user: p.id, email: p.email, person: p })
      }
    })
    afterEach(async () => {
      await sql`DELETE FROM public.bookings WHERE business_id = ${biz}`
      await sql`DELETE FROM public.calendar_accounts WHERE user_id = ANY(${team.map((t) => t.user)})`
      outside.createBookingEvent.mockReset()
      outside.busyTimes.mockReset().mockResolvedValue([])
    })

    it('names everyone, and offers only the times they’re all free', async () => {
      expect((await pub()).hostName).toBe('Ann Able, Ben Bold, and Cat Cole')
      // Ben starts at a quarter past on Wednesdays, and Cat is busy elsewhere from 12:00 to 12:30.
      await sql`INSERT INTO public.availability_schedules (user_id, timezone, weekly_hours) VALUES (${team[1].user}, 'UTC', ${sql.json([{ day: 3, start: 675, end: 840 }])})`
      await book(team[2].person, '2031-06-04T12:00:00Z', { guest: 'other@example.com' })
      expect(await times('2031-06-04T00:00:00Z', '2031-06-04T23:00:00Z')).toEqual(['11:15', '12:45', '13:15'])
      // If one calendar can't be read, nobody knows whether that person is free.
      vi.spyOn(console, 'error').mockImplementation(() => undefined)
      await connectGoogle(team[0].person)
      outside.busyTimes.mockRejectedValueOnce(new Error('Google is down'))
      expect(await availableStarts((await pub()).page, new Date('2031-06-04T00:00:00Z'), new Date('2031-06-05T00:00:00Z'), now)).toMatchObject({ starts: [], calendarUnavailable: true })
      vi.mocked(console.error).mockRestore()
      await sql`DELETE FROM public.availability_schedules WHERE user_id = ${team[1].user}`
      await sql`DELETE FROM public.bookings WHERE host_user_id = ${team[2].user}`
    })

    it('takes everyone’s time, tells each of them, and gives them all the same link', async () => {
      // Ann isn't connected, so Ben's calendar makes the link and invites the guest.
      await connectGoogle(team[1].person)
      await connectGoogle(team[2].person)
      outside.createBookingEvent.mockResolvedValueOnce({ id: 'ev-ben', meetUrl: 'https://meet.google.com/pan-el' }).mockResolvedValueOnce({ id: 'ev-cat', meetUrl: null })
      const id = await booked('2031-06-04T10:00:00Z')
      const all = await rows(id)
      expect(all.map((r) => [r.host, r.main_booking_id === null, r.google_event_id, r.location_detail])).toEqual([
        ['Ben Bold', true, 'ev-ben', 'https://meet.google.com/pan-el'],
        ['Ann Able', false, null, 'https://meet.google.com/pan-el'],
        ['Cat Cole', false, 'ev-cat', 'https://meet.google.com/pan-el'],
      ])
      const [main, cat] = outside.createBookingEvent.mock.calls.map((c) => c[2])
      expect(main).toMatchObject({ meet: true, attendees: [{ email: 'gus@example.com' }], location: undefined })
      expect(main.description).toContain('Hosts: Ben Bold, Ann Able, and Cat Cole')
      expect(cat).toMatchObject({ meet: false, attendees: [], location: 'https://meet.google.com/pan-el' })
      expect(subjects()).toEqual([['ann-able@example.com', 'New booking'], ['ben-bold@example.com', 'New booking'], ['cat-cole@example.com', 'New booking'], ['gus@example.com', 'Booked']])
      expect(emailTo('gus@example.com')!.text).toContain('With: Ben Bold, Ann Able, and Cat Cole')
      // Ann has no Google Calendar here, so she gets a file.
      expect(emailTo(team[0].email)!.attachments).toHaveLength(1)
      expect(emailTo(team[2].email)!.attachments).toBeUndefined()

      expect(await bookPanel('2031-06-04T10:00:00Z', 'ivy@example.com')).toEqual({ ok: false, reason: 'taken' })
      expect(await times('2031-06-04T09:30:00Z', '2031-06-04T10:30:00Z')).toEqual(['09:30', '10:30'])
      // The database refuses anything else at that time for each of them.
      for (const t of team) await expect(book(t.person, '2031-06-04T10:15:00Z')).rejects.toThrow('bookings_no_overlap')
    })

    it('counts once on a client link, however many people host (D-137)', async () => {
      const id = await makeClientLink(biz, team[0].user, { guestName: 'Gus', guestEmail: 'gus@example.com', sessions: 3, settings: { title: 'Panel', durationMinutes: 30, locationType: 'phone', minNoticeMinutes: 0 }, host: { id: null, people: team.map((t) => ({ id: t.id })), everyone: true } })
      const r = await bookCall((await clientLinkPage((await clientLink(id))!))!, input('2031-06-03T10:00:00Z'), { answers: [], clientLinkId: id }, now)
      expect((await rows((r as { bookingId: string }).bookingId)).map((b) => b.client_link_id)).toEqual([id, null, null])
      expect((await clientLink(id))!.left).toBe(2)
    })

    it('is all or nobody, even when two guests book at once', async () => {
      const results = await Promise.all(['a', 'b', 'c'].map((g) => bookPanel('2031-06-04T10:00:00Z', `${g}@example.com`)))
      expect(results.filter((r) => r.ok)).toHaveLength(1)
      expect((await sql`SELECT count(*)::int AS n FROM public.bookings WHERE business_id = ${biz}`)[0].n).toBe(3)
    })

    it('moves for everyone, or not at all', async () => {
      const id = await booked('2031-06-04T10:00:00Z')
      await book(team[2].person, '2031-06-05T10:00:00Z', { guest: 'other@example.com' })
      expect(await rescheduleBooking(id, new Date('2031-06-05T10:00:00Z'), now)).toEqual({ ok: false, reason: 'taken' })
      // Its own time isn't in the way, whoever's row it is.
      outside.sendEmail.mockClear()
      expect(await rescheduleBooking(id, new Date('2031-06-04T10:30:00Z'), now)).toEqual({ ok: true })
      expect((await rows(id)).map((r) => r.starts_at.toISOString())).toEqual(Array(3).fill('2031-06-04T10:30:00.000Z'))
      expect(subjects().map(([to]) => to)).toEqual(['ann-able@example.com', 'ben-bold@example.com', 'cat-cole@example.com', 'gus@example.com'])
      // A host moving it sees times that suit everyone, and doesn't move just their own part.
      const b = (await adminDb().query.bookings.findFirst({ where: (t, { eq }) => eq(t.id, id) }))!
      expect((await timesToMoveTo(b, now)).starts.map((d) => d.toISOString())).not.toContain('2031-06-05T10:00:00.000Z')
      const other = (await rows(id))[1].id as string
      expect(await rescheduleBooking(other, new Date('2031-06-06T10:00:00Z'), now)).toEqual({ ok: false, reason: 'closed' })
      expect(await cancelBooking(other, 'business', now)).toEqual({ ok: false })
      await sql`DELETE FROM public.bookings WHERE host_user_id = ${team[2].user}`
    })

    it('cancels for everyone, and tells the hosts who didn’t cancel it', async () => {
      const id = await booked('2031-06-04T10:00:00Z')
      const main = (await rows(id))[0]
      outside.sendEmail.mockClear()
      expect(await cancelBooking(id, 'business', now, 'Sorry', team[2].user)).toMatchObject({ ok: true })
      expect((await rows(id)).map((r) => [r.status, r.cancelled_by, r.cancellation_note])).toEqual(Array(3).fill(['cancelled', 'business', 'Sorry']))
      expect(main.host).toBe('Ann Able')
      expect(subjects()).toEqual([['ann-able@example.com', 'Cancelled'], ['ben-bold@example.com', 'Cancelled'], ['gus@example.com', 'Cancelled']])
      expect(emailTo(team[1].email)!.text).toContain('Someone at Trio cancelled this booking')
      expect(await times('2031-06-04T10:00:00Z', '2031-06-04T10:00:00Z')).toEqual(['10:00'])
    })

    it('holds everyone’s time while the guest pays, and lets it all go if they don’t', async () => {
      const id = await booked('2031-06-04T10:00:00Z')
      const status = async () => [...new Set((await rows(id)).map((r) => r.status))]
      await sql`UPDATE public.bookings SET status = 'pending_payment', hold_expires_at = '2031-06-02T08:32:00Z', payment_status = 'pending', price_cents = 5000, stripe_checkout_session_id = 'cs_panel' WHERE id = ${id}`
      expect(await status()).toEqual(['pending_payment'])
      expect(await times('2031-06-04T10:00:00Z', '2031-06-04T10:00:00Z')).toEqual([])
      expect(await confirmPaidCheckout('cs_panel', 'pi_panel')).toEqual({ confirmed: id })
      expect(await status()).toEqual(['confirmed'])
      // Money is only on the main one.
      expect((await rows(id)).map((r) => r.price_cents)).toEqual([5000, null, null])
      await sql`UPDATE public.bookings SET status = 'pending_payment' WHERE id = ${id}`
      await releaseHold(id)
      expect(await status()).toEqual(['expired'])
    })

    it('goes ahead without someone who leaves the team', async () => {
      await connectGoogle(team[0].person)
      await connectGoogle(team[1].person)
      outside.createBookingEvent.mockResolvedValueOnce({ id: 'ev-ann', meetUrl: 'https://meet.google.com/ann' }).mockResolvedValueOnce({ id: 'ev-ben', meetUrl: null })
      const id = await booked('2031-06-04T10:00:00Z')
      expect(await upcomingByMember(biz, now)).toEqual(new Map())

      outside.sendEmail.mockClear()
      expect(await releaseMember(team[2].id, now, [team[1].id])).toMatchObject({ cancelled: 0, withoutThem: 1, handed: new Map() })
      expect((await rows(id)).map((r) => r.host)).toEqual(['Ann Able', 'Ben Bold'])
      expect(emailTo('gus@example.com')!.text).toContain('Cat Cole can’t make your Panel with Trio, but Ann Able and Ben Bold will still meet you.')
      expect(subjects().map(([to]) => to)).toEqual(['ann-able@example.com', 'ben-bold@example.com', 'gus@example.com'])

      // Ann's calendar made the link, so Ben's makes a new one. The guest's booking and link to it stay the same.
      outside.createBookingEvent.mockResolvedValueOnce({ id: 'ev-new', meetUrl: 'https://meet.google.com/ben' })
      expect(await releaseMember(team[0].id, now)).toMatchObject({ cancelled: 0, withoutThem: 1 })
      const [left, ...none] = await rows(id)
      expect(none).toEqual([])
      expect(left).toMatchObject({ id, host: 'Ben Bold', status: 'confirmed', google_event_id: 'ev-new', location_detail: 'https://meet.google.com/ben' })
      expect(outside.deleteBookingEvent.mock.calls.map((c) => [c[0], c[2]])).toEqual([[await accountOf(team[0].user), 'ev-ann'], [await accountOf(team[1].user), 'ev-ben']])
      expect(emailTo('gus@example.com')!.text).toContain('https://meet.google.com/ben')
    })
  })

  describe('letting guests choose the length (D-100)', () => {
    let lou: Person
    const lengths = [{ minutes: 15, priceCents: null }, { minutes: 30, priceCents: null }, { minutes: 90, priceCents: null }]
    beforeAll(async () => {
      lou = await person('Lou Long')
      await sql`UPDATE public.booking_pages SET lengths = ${sql.json(lengths)}, duration_minutes = 15, min_notice_minutes = 0 WHERE id = ${lou.page}`
    })
    const pub = async () => (await findPublicPage(lou.slug, lou.pageSlug))!
    const ask = (start: string, minutes?: string) => {
      const form = new FormData()
      for (const [k, v] of Object.entries({ start, name: 'Gus', email: 'gus@example.com', timezone: 'UTC', ...(minutes ? { minutes } : {}) })) form.set(k, v)
      return bookAction(lou.slug, lou.pageSlug, true, {}, form)
    }

    it('offers each length the times with room for it, reading the calendar once', async () => {
      await connectGoogle(lou)
      outside.busyTimes.mockResolvedValue([{ start: new Date('2031-06-04T10:00:00Z'), end: new Date('2031-06-04T16:00:00Z') }])
      const { page } = await pub()
      const [from, to] = [new Date('2031-06-04T00:00:00Z'), new Date('2031-06-05T00:00:00Z')]
      const found = await availableStartsFor(page, [15, 30, 90], from, to, now)
      expect(outside.busyTimes).toHaveBeenCalledTimes(1)
      const times = found.map((f) => f.starts.map((s) => s.toISOString().slice(11, 16)))
      expect(times[0]).toEqual(['09:00', '09:15', '09:30', '09:45', '16:00', '16:15', '16:30', '16:45'])
      expect(times[1]).toEqual(['09:00', '09:30', '16:00', '16:30'])
      expect(times[2]).toEqual([])
      outside.busyTimes.mockResolvedValue([])
      await sql`DELETE FROM public.calendar_accounts WHERE user_id = ${lou.id}`
      // The same as asking for one at a time.
      for (const [i, minutes] of [15, 30, 90].entries()) {
        const all = await availableStartsFor(page, [15, 30, 90], from, to, now)
        expect(all[i].starts).toEqual((await availableStarts({ ...page, durationMinutes: minutes }, from, to, now)).starts)
      }
    })

    it('books the length they chose, says so, and keeps it when they move', async () => {
      const start = (await availableStarts({ ...(await pub()).page, durationMinutes: 90 }, new Date(), new Date(Date.now() + 14 * 24 * 3600_000))).starts[0]
      expect((await ask(start.toISOString(), '90')).booked).toMatchObject({ booking: { startsAt: start, endsAt: new Date(start.getTime() + 90 * 60_000) } })
      for (const to of ['gus@example.com', lou.email]) expect(emailTo(to)!.text).toContain('Length: 90 minutes')
      const [{ id }] = await sql`SELECT id FROM public.bookings WHERE business_id = ${lou.account}`
      const later = (await availableStarts({ ...(await pub()).page, durationMinutes: 90 }, new Date(), new Date(Date.now() + 14 * 24 * 3600_000))).starts.at(-1)!
      expect(await rescheduleBooking(id, later)).toEqual({ ok: true })
      const row = await saved(id)
      expect(row.ends_at.getTime() - row.starts_at.getTime()).toBe(90 * 60_000)
      await sql`DELETE FROM public.bookings WHERE business_id = ${lou.account}`
    })

    it('gives nobody a length the host doesn’t offer', async () => {
      const { starts } = await availableStarts((await pub()).page, new Date(), new Date(Date.now() + 14 * 24 * 3600_000))
      for (const minutes of [undefined, '45', '480', '15.0', '']) expect(await ask(starts[0].toISOString(), minutes)).toMatchObject({ message: expect.stringContaining('isn’t offered'), taken: true })
      expect(await sql`SELECT id FROM public.bookings WHERE business_id = ${lou.account}`).toHaveLength(0)
    })

    it('charges the price of the length', async () => {
      await sql`UPDATE public.booking_pages SET price_cents = 2500, lengths = ${sql.json([{ minutes: 15, priceCents: 2500 }, { minutes: 60, priceCents: 9000 }])} WHERE id = ${lou.page}`
      await sql`INSERT INTO public.stripe_accounts (business_id, stripe_account_id, livemode, charges_enabled) VALUES (${lou.account}, 'acct_lou', false, true)`
      const { page } = await pub()
      const [start] = (await availableStarts({ ...page, durationMinutes: 60 }, new Date(), new Date(Date.now() + 14 * 24 * 3600_000))).starts
      outside.checkout.mockResolvedValueOnce({ id: 'cs_long', url: 'https://checkout.stripe.com/c/pay/cs_long' })
      expect((await ask(start.toISOString(), '60')).payUrl).toContain('stripe.com')
      expect(outside.checkout.mock.lastCall![0]).toMatchObject({ line_items: [{ price_data: { unit_amount: 9000, product_data: { description: 'Lou Long · 60 minutes' } } }] })
      expect((await sql`SELECT price_cents FROM public.bookings WHERE business_id = ${lou.account}`)[0].price_cents).toBe(9000)
    })
  })

  describe('our share of payments on Free (D-124)', () => {
    let fay: Person
    beforeAll(async () => {
      fay = await person('Fay Reed')
      await sql`INSERT INTO public.stripe_accounts (business_id, stripe_account_id, livemode, charges_enabled) VALUES (${fay.account}, 'acct_fay', false, true)`
    })
    afterEach(async () => {
      await sql`DELETE FROM public.bookings WHERE business_id = ${fay.account}`
      await sql`DELETE FROM public.licenses WHERE business_id = ${fay.account}`
      await sql`UPDATE public.booking_pages SET needs_approval = false WHERE id = ${fay.page}`
    })
    /** A guest books at this price. Returns the booking, and what Stripe was asked to do with the payment. */
    const pay = async (cents: number) => {
      await sql`UPDATE public.booking_pages SET price_cents = ${cents} WHERE id = ${fay.page}`
      const pub = (await findPublicPage(fay.slug, fay.pageSlug))!
      const [start] = (await availableStarts(pub.page, new Date(), new Date(Date.now() + 14 * 24 * 3600_000))).starts
      const r = await bookCall(pub, { start: start.toISOString(), name: 'Gus', email: 'gus@example.com', notes: '', timezone: 'UTC' } as Parameters<typeof bookCall>[1], { answers: [] })
      if (!r.ok) throw new Error(r.reason)
      return { id: r.bookingId, asked: asked() }
    }
    const asked = () => (outside.checkout.mock.lastCall?.[0] as { payment_intent_data: { application_fee_amount?: number } } | undefined)?.payment_intent_data
    const upgrade = (status = 'active') => sql`INSERT INTO public.licenses (business_id, product, source, livemode, seats, status, refunded_at) VALUES (${fay.account}, 'pro', 'complimentary', false, 1, ${status}, ${status === 'active' ? null : new Date()})`

    it('keeps 1% on Free, and nothing when that’s under a cent', async () => {
      const { id, asked: free } = await pay(4550)
      expect(free).toEqual({ metadata: { booking_id: id }, application_fee_amount: 45 })
      expect(outside.checkout.mock.lastCall![1]).toMatchObject({ stripeAccount: 'acct_fay' })
      await sql`DELETE FROM public.bookings WHERE id = ${id}`
      expect((await pay(50)).asked).not.toHaveProperty('application_fee_amount')
    })

    it('keeps nothing on Pro, and 1% again once Pro is refunded', async () => {
      await upgrade()
      const { id, asked: pro } = await pay(4550)
      expect(pro).toEqual({ metadata: { booking_id: id } })
      await sql`DELETE FROM public.bookings WHERE id = ${id}`
      await sql`DELETE FROM public.licenses WHERE business_id = ${fay.account}`
      await upgrade('refunded')
      expect((await pay(4550)).asked).toMatchObject({ application_fee_amount: 45 })
    })

    it('goes by the plan they’re on when the guest pays for an accepted request', async () => {
      await sql`UPDATE public.booking_pages SET needs_approval = true WHERE id = ${fay.page}`
      const { id, asked: before } = await pay(4550)
      expect(before).toBeUndefined()
      expect(await acceptRequest(id, new Date())).toMatchObject({ ok: true, paying: true })
      await checkoutForRequest(id)
      expect(asked()).toMatchObject({ application_fee_amount: 45 })
      await sql`UPDATE public.bookings SET stripe_checkout_session_id = NULL WHERE id = ${id}`
      await upgrade()
      await checkoutForRequest(id)
      expect(asked()).toEqual({ metadata: { booking_id: id } })
    })

    describe('when a guest is refunded', () => {
      const refunded = (id: string, cents: number, fee: string | null = 'fee_fay') => processStripeEvent({ id, type: 'charge.refunded', account: 'acct_fay', livemode: false, created: 1_900_000_000,
        data: { object: { id: 'ch_fay', amount: 4550, amount_refunded: cents, application_fee: fee, payment_intent: 'pi_fay', refunded: cents === 4550 } } } as never)

      it('gives our share back, in the same proportion', async () => {
        expect(await refunded('evt_fee_half', 2275)).toBe(true)
        expect(outside.returnFee.mock.lastCall).toEqual(['fee_fay', { amount: 23 }, { idempotencyKey: 'fee-refund:fee_fay:0' }])
        outside.fee.mockResolvedValueOnce({ amount: 45, amount_refunded: 23 })
        await refunded('evt_fee_rest', 4550)
        expect(outside.returnFee.mock.lastCall).toEqual(['fee_fay', { amount: 22 }, { idempotencyKey: 'fee-refund:fee_fay:23' }])
        outside.returnFee.mockClear()
        // The same event again, one that arrives late, and a payment we kept nothing of.
        await refunded('evt_fee_rest', 4550)
        outside.fee.mockResolvedValueOnce({ amount: 45, amount_refunded: 45 })
        await refunded('evt_fee_late', 2275)
        outside.fee.mockClear()
        await refunded('evt_fee_none', 4550, null)
        expect(outside.fee).not.toHaveBeenCalled()
        expect(outside.returnFee).not.toHaveBeenCalled()
      })

      it('leaves another app’s fee alone, and tries again if Stripe can’t be reached', async () => {
        outside.fee.mockRejectedValueOnce(Object.assign(new Error('No such application fee'), { code: 'resource_missing' }))
        expect(await refunded('evt_fee_other', 4550)).toBe(true)
        expect(outside.returnFee).not.toHaveBeenCalled()
        outside.fee.mockRejectedValueOnce(new Error('timed out'))
        await expect(refunded('evt_fee_retry', 4550)).rejects.toThrow('timed out')
        expect(await refunded('evt_fee_retry', 4550)).toBe(true)
        expect(outside.returnFee).toHaveBeenCalledOnce()
      })
    })

    describe('money that takes days to clear (D-131)', () => {
      const checkout = (id: string, type: string, payment_status: string) => processStripeEvent({ id, type, account: 'acct_fay', livemode: false, created: 1_900_000_000,
        data: { object: { id: 'cs_embed', mode: 'payment', payment_status, payment_intent: 'pi_slow', metadata: {} } } } as never)

      it('isn’t offered to guests, because their time is only held for half an hour', async () => {
        await pay(4550)
        expect(outside.checkout.mock.lastCall![0]).toMatchObject({ excluded_payment_method_types: expect.arrayContaining(['us_bank_account']) })
      })

      it('books the time if it’s still held when the money arrives', async () => {
        const { id } = await pay(4550)
        await checkout('evt_slow_done', 'checkout.session.completed', 'unpaid')
        expect(await saved(id)).toMatchObject({ status: 'pending_payment', payment_status: 'pending' })
        await checkout('evt_slow_paid', 'checkout.session.async_payment_succeeded', 'paid')
        expect(await saved(id)).toMatchObject({ status: 'confirmed', payment_status: 'paid', stripe_payment_intent_id: 'pi_slow' })
        expect(outside.refund).not.toHaveBeenCalled()
      })

      it('gives the money back, once, if the time has gone', async () => {
        const { id } = await pay(4550)
        await checkout('evt_late_done', 'checkout.session.completed', 'unpaid')
        await releaseHold(id)
        await checkout('evt_late_paid', 'checkout.session.async_payment_succeeded', 'paid')
        await checkout('evt_late_paid', 'checkout.session.async_payment_succeeded', 'paid')
        expect(await saved(id)).toMatchObject({ status: 'expired', payment_status: 'refunded' })
        expect(outside.refund).toHaveBeenCalledOnce()
        expect(outside.refund.mock.lastCall).toEqual([{ payment_intent: 'pi_slow', metadata: { booking_id: id } }, { stripeAccount: 'acct_fay', idempotencyKey: `refund:${id}` }])
      })
    })
  })

  describe('going live with Stripe (D-122)', () => {
    let tess: Person
    beforeAll(async () => {
      tess = await person('Tess Mode')
      await sql`UPDATE public.booking_pages SET price_cents = 2500 WHERE id = ${tess.page}`
      await sql`INSERT INTO public.stripe_accounts (business_id, stripe_account_id, livemode, details_submitted, charges_enabled, payouts_enabled) VALUES (${tess.account}, 'acct_tess_test', false, true, true, true)`
    })
    afterEach(() => { site.live = false })
    const connect = () => getOrCreateConnectedAccount({ business: { id: tess.account, name: 'Tess Mode' }, user: { email: tess.email } } as unknown as Workspace)
    const row = async () => (await sql`SELECT stripe_account_id, livemode, charges_enabled, payouts_enabled, details_submitted FROM public.stripe_accounts WHERE business_id = ${tess.account}`)[0]

    it('uses a test connection only while the site is in test mode', async () => {
      expect(await paymentAccount(tess.account)).toBe('acct_tess_test')
      expect(await connect()).toBe('acct_tess_test')
      site.live = true
      expect(await getStripeAccount(tess.account)).toBeUndefined()
      expect(await paymentAccount(tess.account)).toBeNull()
      expect(outside.newAccount).not.toHaveBeenCalled()
    })

    it('doesn’t take a paid booking through a test connection once it’s live', async () => {
      site.live = true
      const { page } = (await findPublicPage(tess.slug, tess.pageSlug))!
      const [start] = (await availableStarts(page, new Date(), new Date(Date.now() + 14 * 24 * 3600_000))).starts
      const form = new FormData()
      for (const [k, v] of Object.entries({ start: start.toISOString(), timezone: 'UTC', name: 'Gus', email: 'gus@example.com' })) form.set(k, v)
      const result = await bookAction(tess.slug, tess.pageSlug, true, {}, form)
      expect(result.message).toBe('This can’t be booked online right now. Please contact the host.')
      expect(outside.checkout).not.toHaveBeenCalled()
      expect(await sql`SELECT id FROM public.bookings WHERE business_id = ${tess.account}`).toHaveLength(0)
    })

    it('makes a live account to replace it, which takes payments once Stripe says so', async () => {
      site.live = true
      expect(await connect()).toBe('acct_live')
      expect(await row()).toEqual({ stripe_account_id: 'acct_live', livemode: true, charges_enabled: false, payouts_enabled: false, details_submitted: false })
      expect(await paymentAccount(tess.account)).toBeNull()
      await sql`UPDATE public.stripe_accounts SET charges_enabled = true WHERE business_id = ${tess.account}`
      expect(await paymentAccount(tess.account)).toBe('acct_live')
      expect(await connect()).toBe('acct_live')
      expect(outside.newAccount).toHaveBeenCalledTimes(1)
    })
  })

  describe('people a guest brings (D-101)', () => {
    let ora: Person
    beforeAll(async () => {
      ora = await person('Ora Host')
      await sql`UPDATE public.booking_pages SET allow_others = true WHERE id = ${ora.page}`
    })
    beforeEach(async () => { await sql`DELETE FROM public.rate_limits` })
    afterEach(async () => { await sql`DELETE FROM public.bookings WHERE host_user_id = ${ora.id}` })
    const bring = async (others: string, over: Record<string, string> = {}) => {
      const { page } = (await findPublicPage(ora.slug, ora.pageSlug))!
      const { starts } = await availableStarts(page, new Date(), new Date(Date.now() + 14 * 86_400_000))
      const form = new FormData()
      for (const [k, v] of Object.entries({ start: starts[0].toISOString(), name: 'Gus', email: 'gus@example.com', timezone: 'UTC', notes: 'Buy at https://evil.example', others, ...over })) form.set(k, v)
      return bookAction(ora.slug, ora.pageSlug, true, {}, form)
    }
    const row = async () => (await sql`SELECT id, other_guests FROM public.bookings WHERE host_user_id = ${ora.id}`)[0]
    const file = (to: string) => emailTo(to)!.attachments![0].content.replace(/\r\n /g, '')

    it('invites them, tells them about changes, and gives them nothing to change it with', async () => {
      await connectGoogle(ora)
      outside.createBookingEvent.mockResolvedValue({ id: 'ev', meetUrl: null })
      outside.updateBookingEvent.mockResolvedValue(true)
      expect((await bring('Ann@Example.com, bo@example.com, gus@example.com')).booked).toBeDefined()
      const { id, other_guests } = await row()
      expect(other_guests).toEqual(['ann@example.com', 'bo@example.com'])
      // Google invites the guest who booked. The others hear from us, so nobody is invited twice.
      expect(outside.createBookingEvent.mock.lastCall![2]).toMatchObject({ attendees: [{ email: 'gus@example.com' }], description: expect.stringContaining('Also invited: ann@example.com, bo@example.com') })
      for (const to of ['ann@example.com', 'bo@example.com']) {
        const mail = emailTo(to)!
        expect(mail.subject).toContain('Invitation: ')
        expect(mail.text + mail.html + file(to)).not.toMatch(/\/m\/|evil|bo@example.com, |ann@example.com, /)
        expect(file(to)).toContain('METHOD:REQUEST')
        expect(file(to)).toContain(`mailto:${to}`)
      }
      expect(emailTo(ora.email)!.text).toContain('Also invited: ann@example.com, bo@example.com')

      const later = (await availableStarts((await findPublicPage(ora.slug, ora.pageSlug))!.page, new Date(), new Date(Date.now() + 14 * 86_400_000))).starts.at(-1)!
      expect(await rescheduleBooking(id, later)).toEqual({ ok: true })
      expect(emailTo('ann@example.com')!.subject).toContain('New time: ')
      expect(await cancelBooking(id, 'business', new Date(), 'Sorry Gus')).toMatchObject({ ok: true })
      expect(emailTo('bo@example.com')!.subject).toContain('Cancelled: ')
      expect(emailTo('bo@example.com')!.text).not.toContain('Sorry Gus')
      expect(file('bo@example.com')).toContain('METHOD:CANCEL')
      await sql`DELETE FROM public.calendar_accounts WHERE user_id = ${ora.id}`
    })

    it('only when the host allows it, and only real addresses', async () => {
      expect((await bring('ann@')).errors).toEqual({ others: expect.stringContaining('ann@') })
      expect((await bring('a@example.com b@example.com c@example.com d@example.com e@example.com f@example.com')).errors).toEqual({ others: 'You can add up to 5 people' })
      expect((await bring('ann@example.com', { name: 'Win at evil.com' })).errors).toHaveProperty('name')
      await sql`UPDATE public.booking_pages SET allow_others = false WHERE id = ${ora.page}`
      expect((await bring('ann@example.com')).booked).toBeDefined()
      expect((await row()).other_guests).toEqual([])
      expect(emailTo('ann@example.com')).toBeUndefined()
      await sql`UPDATE public.booking_pages SET allow_others = true WHERE id = ${ora.page}`
    })

    it('can’t be used to write to lots of people', async () => {
      // Each address only gets so many, however it's added.
      for (let i = 0; i < 10; i++) expect(await allow('bookingsPerEmail', 'ann@example.com')).toBe(true)
      expect((await bring('ann@example.com')).message).toContain('can’t invite any more people')
      // And so does each page, which has used one already.
      expect(await allow('othersPerPage', ora.page, undefined, 59)).toBe(true)
      expect((await bring('new@example.com')).message).toContain('can’t invite any more people')
      expect(await row()).toBeUndefined()
      expect((await bring('')).booked).toBeDefined()
    })
  })

  describe('hours for one event type (D-103)', () => {
    let hana: Person
    beforeAll(async () => {
      hana = await person('Hana Fox')
      await sql`UPDATE public.booking_pages SET min_notice_minutes = 0, window_days = 60 WHERE id = ${hana.page}`
    })
    const setHours = (hours: unknown) => as(sql, hana.id, (tx) => tx`UPDATE public.booking_pages SET hours = ${hours === null ? null : tx.json(hours as never)} WHERE id = ${hana.page}`)
    const day = async (date = '2031-06-04') => (await availableStarts((await findPublicPage(hana.slug, hana.pageSlug))!.page, new Date(`${date}T00:00:00Z`), new Date(`${date}T23:59:00Z`), now)).starts.map((s) => s.toISOString().slice(11, 16))

    it('offers, takes and moves bookings only inside them', async () => {
      expect(await day()).toHaveLength(16)
      await setHours([{ day: 3, start: 18 * 60, end: 19 * 60 }])
      expect(await day()).toEqual(['18:00', '18:30'])
      expect(await day('2031-06-05')).toEqual([])
      const { page, business } = (await findPublicPage(hana.slug, hana.pageSlug))!
      const at = (start: string) => bookCall({ page, business } as Parameters<typeof bookCall>[0], { start, name: 'Gus', email: 'gus@example.com', phone: '555 0100', notes: '', timezone: 'UTC' } as Parameters<typeof bookCall>[1], { answers: [] } as never, now)
      expect(await at('2031-06-04T10:00:00Z')).toMatchObject({ ok: false, reason: 'taken' })
      const made = await at('2031-06-04T18:00:00Z')
      if (!made.ok) throw new Error(made.reason)
      // The guest and the host both move it inside those hours.
      expect(await rescheduleBooking(made.bookingId, new Date('2031-06-11T10:00:00Z'), now)).toEqual({ ok: false, reason: 'taken' })
      const b = await saved(made.bookingId)
      const choices = await timesToMoveTo({ id: b.id, businessId: b.business_id, startsAt: b.starts_at, endsAt: b.ends_at, bookingPageId: b.booking_page_id, hostMembershipId: b.host_membership_id }, now)
      expect(new Set(choices.starts.map((s) => s.toISOString().slice(11, 16)))).toEqual(new Set(['18:00', '18:30']))
      expect(await rescheduleBooking(made.bookingId, new Date('2031-06-11T18:30:00Z'), now)).toEqual({ ok: true })
      // Going back to usual hours.
      await setHours(null)
      expect(await day()).toHaveLength(16)
    })

    it('offers nothing when they can’t be read, and refuses anything that isn’t a list', async () => {
      await setHours([{ day: 9, start: 'early' }])
      expect(await day()).toEqual([])
      await expect(setHours({ mornings: true })).rejects.toThrow('booking_pages_hours_array')
      await setHours(null)
    })
  })

  describe('reminders the host controls (D-104)', () => {
    let ravi: Person
    beforeAll(async () => {
      ravi = await person('Ravi Sen')
      await sql`INSERT INTO public.workspace_subscriptions (business_id, livemode, source, plan, status) VALUES (${ravi.account}, false, 'complimentary', 'solo', 'active')`
    })
    beforeEach(() => { outside.deliverEmail.mockReset().mockResolvedValue('sent') })
    afterEach(async () => {
      await sql`DELETE FROM public.bookings WHERE business_id = ${ravi.account}`
      await sql`UPDATE public.booking_pages SET reminders = NULL, reminder_note = NULL WHERE id = ${ravi.page}`
    })
    const choose = (minutes: number[] | null, note: string | null = null) => as(sql, ravi.id, (tx) => tx`UPDATE public.booking_pages SET reminders = ${minutes}, reminder_note = ${note} WHERE id = ${ravi.page}`)
    /** Booked at one moment for another. */
    const bookedAt = async (made: string, start: string) => {
      const id = await book(ravi, start)
      await sql`UPDATE public.bookings SET created_at = ${made} WHERE id = ${id}`
      return id
    }
    /** How many emails go out when the schedule runs at that time. */
    const runAt = async (time: string) => (await sendDueReminders(new Date(time))).sent
    const texts = () => outside.deliverEmail.mock.calls.map((c) => (c[1] as unknown as EmailMessage).text)

    it('sends each one once, at its time, with the host’s words', async () => {
      await choose([2880, 60], 'Bring an apron.')
      await bookedAt('2031-06-01T09:00:00Z', '2031-06-10T10:00:00Z')
      expect(await runAt('2031-06-08T09:59:00Z')).toBe(0)
      expect(await runAt('2031-06-08T10:00:00Z')).toBe(1)
      expect(await runAt('2031-06-08T10:15:00Z')).toBe(0)
      // The usual day before isn't one of theirs.
      expect(await runAt('2031-06-09T10:15:00Z')).toBe(0)
      const both = await Promise.all([runAt('2031-06-10T09:00:00Z'), runAt('2031-06-10T09:00:00Z')])
      expect(both.sort()).toEqual([0, 1])
      expect(await runAt('2031-06-10T09:45:00Z')).toBe(0)
      expect(texts()).toHaveLength(2)
      for (const text of texts()) expect(text).toContain('Bring an apron.')
      expect(new Set(outside.deliverEmail.mock.calls.map((c) => (c[2] as { idempotencyKey: string }).idempotencyKey)).size).toBe(2)
    })

    it('leaves out any whose time had passed when they booked', async () => {
      await choose([2880, 1440, 60])
      await bookedAt('2031-06-09T18:00:00Z', '2031-06-10T10:00:00Z')
      expect(await runAt('2031-06-09T18:15:00Z')).toBe(0)
      expect(await runAt('2031-06-10T09:00:00Z')).toBe(1)
      await bookedAt('2031-06-11T09:30:00Z', '2031-06-11T10:00:00Z')
      expect(await runAt('2031-06-11T09:45:00Z')).toBe(0)
    })

    it('starts again when a booking moves, from what’s still ahead', async () => {
      await choose([1440, 60])
      const id = await bookedAt('2031-06-01T09:00:00Z', '2031-06-10T10:00:00Z')
      expect(await runAt('2031-06-09T10:00:00Z')).toBe(1)
      expect(await rescheduleBooking(id, new Date('2031-06-10T15:00:00Z'), new Date('2031-06-09T20:00:00Z'), { userId: ravi.id })).toEqual({ ok: true })
      // The day before the new time was this afternoon. They've just been told about the change.
      expect(await runAt('2031-06-09T20:15:00Z')).toBe(0)
      expect(await runAt('2031-06-10T14:00:00Z')).toBe(1)
      expect(await rescheduleBooking(id, new Date('2031-06-20T10:00:00Z'), new Date('2031-06-10T14:10:00Z'), { userId: ravi.id })).toEqual({ ok: true })
      expect(await runAt('2031-06-19T10:00:00Z')).toBe(1)
      expect(await runAt('2031-06-20T09:00:00Z')).toBe(1)
    })

    it('sends one, not several, when they’ve piled up, and follows changes to the event type', async () => {
      await choose([2880, 1440, 60])
      await bookedAt('2031-06-01T09:00:00Z', '2031-06-10T10:00:00Z')
      expect(await runAt('2031-06-09T11:00:00Z')).toBe(1)
      expect(await runAt('2031-06-09T11:15:00Z')).toBe(0)
      // Adding an earlier one afterwards doesn't send it late.
      await choose([4320, 60])
      expect(await runAt('2031-06-09T11:30:00Z')).toBe(0)
      await choose([])
      expect(await runAt('2031-06-10T09:30:00Z')).toBe(0)
      await choose([60])
      expect(await runAt('2031-06-10T09:30:00Z')).toBe(1)
    })

    it('keeps the day before as it was, also for bookings already reminded', async () => {
      const old = await bookedAt('2031-06-01T09:00:00Z', '2031-06-10T10:00:00Z')
      await bookedAt('2031-06-01T09:00:00Z', '2031-06-10T11:00:00Z')
      await sql`UPDATE public.bookings SET reminder_sent_at = '2031-06-09T10:00:00Z' WHERE id = ${old}`
      expect(await runAt('2031-06-09T11:00:00Z')).toBe(1)
      expect(await runAt('2031-06-10T09:30:00Z')).toBe(0)
      expect(texts()[0]).toContain('11:00')
    })

    it('tries again, once, when an email couldn’t be sent', async () => {
      await choose([1440, 60])
      const id = await bookedAt('2031-06-01T09:00:00Z', '2031-06-10T10:00:00Z')
      outside.deliverEmail.mockResolvedValueOnce('failed')
      expect(await runAt('2031-06-09T10:00:00Z')).toBe(0)
      expect(await saved(id)).toMatchObject({ reminder_sent_at: null, reminder_minutes: null })
      expect(await runAt('2031-06-09T10:15:00Z')).toBe(1)
      outside.deliverEmail.mockResolvedValueOnce('failed')
      expect(await runAt('2031-06-10T09:00:00Z')).toBe(0)
      // Only the hour before is owed, never the day before again.
      expect(await saved(id)).toMatchObject({ reminder_minutes: 1440 })
      expect(await runAt('2031-06-10T09:15:00Z')).toBe(1)
      expect(await runAt('2031-06-10T09:30:00Z')).toBe(0)
    })

    it('only takes times and words that make sense', async () => {
      for (const bad of [[5], [60, 120, 180, 240], [100_000]]) await expect(choose(bad)).rejects.toThrow('booking_pages_reminders')
      await expect(sql`UPDATE public.booking_pages SET reminders = array[60, null]::int[] WHERE id = ${ravi.page}`).rejects.toThrow('booking_pages_reminders')
      await expect(choose(null, 'x'.repeat(501))).rejects.toThrow('booking_pages_reminder_note_length')
    })
  })

  describe('requests the host says yes to (D-105)', () => {
    let pam: Person
    const start = '2031-06-12T10:00:00Z'
    beforeAll(async () => {
      pam = await person('Pam Reed')
      await sql`UPDATE public.booking_pages SET needs_approval = true, min_notice_minutes = 0, window_days = 60, location_type = 'phone', location_detail = 'Secret number' WHERE id = ${pam.page}`
    })
    beforeEach(() => { outside.checkout.mockResolvedValue({ id: 'cs_request', url: 'https://checkout.stripe.com/c/pay/cs_request' }) })
    afterEach(async () => {
      await sql`DELETE FROM public.bookings WHERE business_id = ${pam.account}`
      await sql`UPDATE public.booking_pages SET price_cents = NULL WHERE id = ${pam.page}`
      await sql`DELETE FROM public.stripe_accounts WHERE business_id = ${pam.account}`
      outside.checkout.mockResolvedValue({ id: 'cs_embed', url: 'https://checkout.stripe.com/c/pay/cs_embed' })
    })
    const pub = async (p = pam) => (await findPublicPage(p.slug, p.pageSlug))!
    const input = (at: string, email = 'gus@example.com') => ({ start: at, name: 'Gus', email, phone: '+1 555 010 0000', notes: '', timezone: 'UTC' }) as Parameters<typeof bookCall>[1]
    const ask = async (at = start, email?: string, others: string[] = []) => { const r = await bookCall(await pub(), input(at, email), { answers: [], others }, now); if (!r.ok) throw new Error(r.reason); return r }
    const later = (hours: number) => new Date(now.getTime() + hours * 3600_000)
    const charge = async (ready = true) => {
      await sql`UPDATE public.booking_pages SET price_cents = 5000 WHERE id = ${pam.page}`
      await sql`INSERT INTO public.stripe_accounts (business_id, stripe_account_id, livemode, charges_enabled) VALUES (${pam.account}, 'acct_pam', false, ${ready})`
    }
    const mail = () => outside.sendEmail.mock.calls.map((c) => [c[0], (c[1] as EmailMessage).subject.split(':')[0]])

    it('holds the time as strictly as a booking, and says plainly that it isn’t one yet', async () => {
      const { bookingId } = await ask(start, undefined, ['ann@example.com'])
      const b = await saved(bookingId)
      expect(b).toMatchObject({ status: 'requested', needs_approval: true, approved_at: null })
      // Three days to answer.
      expect(b.hold_expires_at).toEqual(later(72))
      // Nobody else gets it, from the page or behind its back.
      expect((await availableStarts((await pub()).page, new Date(start), new Date(start), now)).starts).toEqual([])
      expect(await bookCall(await pub(), input(start, 'other@example.com'), { answers: [] }, now)).toEqual({ ok: false, reason: 'taken' })
      await expect(book(pam, start)).rejects.toMatchObject({ code: '23P01', constraint_name: 'bookings_no_overlap' })
      // The guest and the host hear about it. The people the guest is bringing don't, and nothing's on a calendar.
      expect(emailTo('gus@example.com')).toMatchObject({ subject: 'Request sent: 30-minute meeting with Pam Reed', text: expect.stringContaining('It isn’t confirmed yet') })
      expect(emailTo('gus@example.com')!.text).not.toMatch(/Secret number|You’re booked/)
      expect(emailTo('gus@example.com')!.attachments).toBeUndefined()
      expect(emailTo(pam.email)!.text).toContain(`Accept or decline: ${answerUrl(bookingId)}`)
      expect(emailTo('ann@example.com')).toBeUndefined()
      expect(outside.createBookingEvent).not.toHaveBeenCalled()
      expect(await guestCalendarFile(bookingId)).toBeNull()
      // It's less when the meeting is sooner, so it always runs out first.
      expect((await saved((await ask('2031-06-02T09:00:00Z', 'soon@example.com')).bookingId)).hold_expires_at).toEqual(later(0.5))
    })

    it('books it once the host accepts, and only then tells everyone where to go', async () => {
      const { bookingId } = await ask(start, undefined, ['ann@example.com'])
      outside.sendEmail.mockClear()
      expect(await acceptRequest(bookingId, later(48))).toEqual({ ok: true, paying: false })
      // Reminders count from now, not from when they asked.
      expect(await saved(bookingId)).toMatchObject({ status: 'confirmed', approved_at: later(48), hold_expires_at: null, reminder_minutes: (8 * 24 + 2) * 60 })
      expect(mail().sort()).toEqual([['ann@example.com', 'Invitation'], ['gus@example.com', 'Booked'], [pam.email, 'New booking']])
      expect(emailTo('gus@example.com')!.text).toContain('Secret number')
      expect(await acceptRequest(bookingId, later(49))).toEqual({ ok: false, reason: 'closed' })
      expect(await closeRequest(bookingId, 'business')).toBe(false)
    })

    it('doesn’t let the guest move it to a time the host never agreed to', async () => {
      const { bookingId } = await ask()
      await acceptRequest(bookingId, now)
      expect(await rescheduleBooking(bookingId, new Date('2031-06-12T14:00:00Z'), now)).toEqual({ ok: false, reason: 'closed' })
      expect(emailTo('gus@example.com')!.text).toContain('Cancel this booking: ')
      expect(emailTo('gus@example.com')!.text).not.toContain('eschedule')
      expect(await rescheduleBooking(bookingId, new Date('2031-06-12T14:00:00Z'), now, { userId: pam.id })).toEqual({ ok: true })
      expect(await cancelBooking(bookingId, 'guest', now)).toMatchObject({ ok: true })
    })

    it('tells the guest no, with the host’s message, and frees the time', async () => {
      const { bookingId } = await ask()
      outside.sendEmail.mockClear()
      expect(await closeRequest(bookingId, 'business', 'I’m away that week.', pam.id)).toBe(true)
      expect(await saved(bookingId)).toMatchObject({ status: 'cancelled', cancelled_by: 'business', approved_at: null, cancellation_note: 'I’m away that week.' })
      // The host knows: they did it.
      expect(mail()).toEqual([['gus@example.com', 'Not booked']])
      expect(emailTo('gus@example.com')!.text).toMatch(/didn’t accept your request[^]*“I’m away that week.”[^]*Choose another time: /)
      expect((await ask(start, 'other@example.com')).ok).toBe(true)
      // Someone else declining it is news to the host.
      await closeRequest((await ask('2031-06-13T10:00:00Z')).bookingId, 'business', undefined, crypto.randomUUID())
      expect(emailTo(pam.email)!.subject).toContain('Request declined')
    })

    it('lets the guest take it back', async () => {
      const { bookingId } = await ask()
      outside.sendEmail.mockClear()
      expect(await cancelBooking(bookingId, 'guest', now)).toEqual({ ok: true, refund: 'not_paid', refundFailed: false })
      expect(mail()).toEqual([[pam.email, 'Request taken back']])
      expect(await acceptRequest(bookingId, now)).toEqual({ ok: false, reason: 'closed' })
    })

    it('lets only one answer win when several come at once', async () => {
      for (const day of [12, 13, 16, 17, 18]) {
        const { bookingId } = await ask(`2031-06-${day}T12:00:00Z`, `g${day}@example.com`)
        outside.sendEmail.mockClear()
        const [accepted, declined, withdrawn] = await Promise.all([acceptRequest(bookingId, now), closeRequest(bookingId, 'business'), closeRequest(bookingId, 'guest')])
        expect([accepted.ok, declined, withdrawn].filter(Boolean)).toHaveLength(1)
        expect((await saved(bookingId)).status).toBe(accepted.ok ? 'confirmed' : 'cancelled')
        expect(mail().filter(([to]) => to === `g${day}@example.com`).length).toBeLessThanOrEqual(1)
      }
    })

    it('runs out before the meeting, and tells the guest once, even if that takes two tries', async () => {
      const { bookingId } = await ask()
      expect(await tellLapsedRequests(later(71))).toBe(0)
      expect(await acceptRequest(bookingId, later(72))).toEqual({ ok: false, reason: 'closed' })
      await expireOldHolds(later(72))
      expect((await saved(bookingId)).status).toBe('expired')
      outside.deliverEmail.mockResolvedValueOnce('failed')
      outside.sendEmail.mockClear()
      expect(await tellLapsedRequests(later(72))).toBe(0)
      expect(outside.sendEmail).not.toHaveBeenCalled()
      expect(await tellLapsedRequests(later(73))).toBe(1)
      expect(await tellLapsedRequests(later(74))).toBe(0)
      const sent = outside.deliverEmail.mock.calls.map((c) => [c[0], (c[1] as EmailMessage).subject.split(':')[0]])
      expect(sent).toEqual(Array(2).fill(['gus@example.com', 'Not booked']))
      expect(mail()).toEqual([[pam.email, 'Request ran out']])
    })

    it('gives the time to someone else once it has run out, and still tells the first guest', async () => {
      const { bookingId } = await ask()
      const second = await bookCall(await pub(), input(start, 'next@example.com'), { answers: [] }, later(73))
      expect(second.ok).toBe(true)
      expect((await saved(bookingId)).status).toBe('expired')
      expect(await tellLapsedRequests(later(73))).toBe(1)
      expect(outside.deliverEmail.mock.calls.at(-1)![0]).toBe('gus@example.com')
    })

    it('charges nobody until the host accepts, and then asks them to pay', async () => {
      await charge()
      const { bookingId, checkoutUrl } = await ask()
      expect(checkoutUrl).toBeUndefined()
      expect(outside.checkout).not.toHaveBeenCalled()
      expect(emailTo('gus@example.com')!.text).toContain('You haven’t been charged. If they accept, we’ll send you a link to pay $50.')
      expect(await checkoutForRequest(bookingId, now)).toBeNull()

      expect(await acceptRequest(bookingId, later(10))).toEqual({ ok: true, paying: true })
      expect(await saved(bookingId)).toMatchObject({ status: 'pending_payment', hold_expires_at: later(34), payment_status: 'pending', stripe_checkout_session_id: null })
      expect(emailTo('gus@example.com')).toMatchObject({ subject: expect.stringContaining('Accepted: pay to confirm'), text: expect.stringMatching(/Pay \$50: .*\/m\//) })
      // Someone with only the booking's ID can't end it early.
      await releaseHold(bookingId)
      expect((await saved(bookingId)).status).toBe('pending_payment')

      expect(await checkoutForRequest(bookingId, later(11))).toBe('https://checkout.stripe.com/c/pay/cs_request')
      const page = outside.checkout.mock.calls[0][0] as { expires_at: number; success_url: string; line_items: { price_data: { unit_amount: number } }[] }
      expect(page).toMatchObject({ line_items: [{ price_data: { unit_amount: 5000 } }], success_url: expect.stringContaining('/m/') })
      expect(page.expires_at * 1000).toBe(later(34).getTime() - 60_000)
      // Coming back gives them the same page, not a second one to pay.
      expect(await checkoutForRequest(bookingId, later(12))).toBe('https://checkout.stripe.com/c/pay/again')
      expect(outside.checkout).toHaveBeenCalledOnce()

      outside.sendEmail.mockClear()
      expect(await confirmPaidCheckout('cs_request', 'pi_request', undefined, later(13))).toEqual({ confirmed: bookingId })
      await afterConfirmed(bookingId)
      expect(await saved(bookingId)).toMatchObject({ status: 'confirmed', payment_status: 'paid', reminder_minutes: (10 * 24 + 2 - 13) * 60 })
      expect(mail()).toEqual([['gus@example.com', 'Booked'], [pam.email, 'New booking']])
    })

    it('never leaves two payment pages open when the guest presses twice', async () => {
      await charge()
      const { bookingId } = await ask()
      await acceptRequest(bookingId, now)
      outside.checkout.mockResolvedValueOnce({ id: 'cs_first', url: 'https://checkout.stripe.com/first' }).mockResolvedValueOnce({ id: 'cs_second', url: 'https://checkout.stripe.com/second' })
      const urls = await Promise.all([checkoutForRequest(bookingId, now), checkoutForRequest(bookingId, now)])
      const kept = (await saved(bookingId)).stripe_checkout_session_id as string
      expect(urls).toContain(kept === 'cs_first' ? 'https://checkout.stripe.com/first' : 'https://checkout.stripe.com/second')
      expect(outside.closePage.mock.calls.map((c) => c[0])).toEqual([kept === 'cs_first' ? 'cs_second' : 'cs_first'])
    })

    it('lets the host change their mind before it’s paid, and refunds a payment that arrives anyway', async () => {
      await charge()
      const { bookingId } = await ask()
      await acceptRequest(bookingId, now)
      await checkoutForRequest(bookingId, now)
      outside.sendEmail.mockClear()
      expect(await cancelBooking(bookingId, 'business', now, 'Sorry, I’m ill.', pam.id)).toMatchObject({ ok: true })
      expect(outside.closePage).toHaveBeenCalledWith('cs_request', {}, { stripeAccount: 'acct_pam' })
      expect(mail()).toEqual([['gus@example.com', 'Cancelled']])
      expect(await confirmPaidCheckout('cs_request', 'pi_late')).toMatchObject({ refundLate: { bookingId, paymentIntentId: 'pi_late', account: 'acct_pam' } })
      expect((await saved(bookingId)).status).toBe('cancelled')
    })

    it('says who didn’t pay in time, and doesn’t accept what can’t be paid for', async () => {
      await charge()
      const { bookingId } = await ask()
      await sql`UPDATE public.stripe_accounts SET charges_enabled = false WHERE business_id = ${pam.account}`
      expect(await acceptRequest(bookingId, now)).toEqual({ ok: false, reason: 'payments' })
      expect((await saved(bookingId)).status).toBe('requested')
      await sql`UPDATE public.stripe_accounts SET charges_enabled = true WHERE business_id = ${pam.account}`
      await acceptRequest(bookingId, now)
      expect(await checkoutForRequest(bookingId, later(24))).toBeNull()
      await expireOldHolds(later(24))
      outside.sendEmail.mockClear()
      expect(await tellLapsedRequests(later(24))).toBe(1)
      expect((outside.deliverEmail.mock.calls.at(-1)![1] as EmailMessage).text).toMatch(/wasn’t paid for in time[^]*You haven’t been charged/)
      expect(mail()).toEqual([[pam.email, 'Not paid']])
    })

    it('gives each host their own link, which a guest’s link can’t stand in for', async () => {
      const { bookingId } = await ask()
      const token = answerUrl(bookingId).split('/r/')[1]
      expect(await requestFromLink(token)).toMatchObject({ userId: pam.id, booking: { id: bookingId } })
      const [, guest] = /\/m\/(\S+)/.exec(emailTo('gus@example.com')!.text)!
      expect(guest).toMatch(new RegExp(`^${bookingId}\\.`))
      expect(await requestFromLink(guest)).toBeNull()
      expect(await requestFromLink(`${token}x`)).toBeNull()
      // An ordinary booking has nothing to answer.
      expect(await requestFromLink(answerUrl(await book(pam, '2031-06-13T10:00:00Z')).split('/r/')[1])).toBeNull()
    })

    it('asks everyone hosting together, takes one yes for all of them, and is off when one leaves', async () => {
      const biz = await as(sql, pam.id, async (tx) => (await tx<{ id: string }[]>`SELECT public.create_business('Duo', 'duo') AS id`)[0].id)
      await sql`UPDATE public.businesses SET timezone = 'UTC' WHERE id = ${biz}`
      const [{ id: page }] = await sql`INSERT INTO public.booking_pages (business_id, slug, title, duration_minutes, location_type, needs_everyone, needs_approval, min_notice_minutes, window_days) VALUES (${biz}, 'pair', 'Pair', 30, 'phone', true, true, 0, 60) RETURNING id`
      const team: (Person & { member: string })[] = []
      for (const name of ['Uma Vane', 'Wes Xu']) {
        const p = await person(name)
        const [m] = await sql`INSERT INTO public.memberships (business_id, user_id, role, coaches) VALUES (${biz}, ${p.id}, 'coach', true) RETURNING id`
        await sql`INSERT INTO public.booking_page_hosts (booking_page_id, business_id, membership_id) VALUES (${page}, ${biz}, ${m.id})`
        team.push({ ...p, member: m.id })
      }
      const askBoth = async (at: string) => { const r = await bookCall((await findPublicPage('duo', 'pair'))!, input(at), { answers: [] }, now); if (!r.ok) throw new Error(r.reason); return r.bookingId }
      const statuses = async () => (await sql`SELECT status FROM public.bookings WHERE business_id = ${biz} ORDER BY starts_at, id`).map((r) => r.status)

      const first = await askBoth(start)
      expect(await statuses()).toEqual(['requested', 'requested'])
      const links = team.map((t) => /\/r\/(\S+)/.exec(emailTo(t.email)!.text)![1])
      expect(new Set(links).size).toBe(2)
      for (const [i, link] of links.entries()) expect(await requestFromLink(link)).toMatchObject({ userId: team[i].id, booking: { id: first } })
      expect(await acceptRequest(first, now)).toMatchObject({ ok: true })
      expect(await statuses()).toEqual(['confirmed', 'confirmed'])
      for (const t of team) expect(emailTo(t.email)!.subject).toContain('New booking')

      // Someone who leaves takes the unanswered request with them: it was for both. Their link stops working too.
      const second = await askBoth('2031-06-13T10:00:00Z')
      const [uma, wes] = team
      const umas = /\/r\/(\S+)/.exec(emailTo(uma.email)!.text)![1]
      outside.sendEmail.mockClear()
      await releaseMember(uma.member, now)
      expect((await saved(second)).status).toBe('cancelled')
      expect(mail()).toEqual(expect.arrayContaining([['gus@example.com', 'Not booked'], [wes.email, 'Request declined']]))
      await sql`UPDATE public.memberships SET status = 'inactive' WHERE id = ${uma.member}`
      expect(await requestFromLink(umas)).toBeNull()
      expect((await saved(first)).status).toBe('confirmed')
      await sql`DELETE FROM public.businesses WHERE id = ${biz}`
    })

    it('leaves group events and other bookings alone', async () => {
      await expect(sql`UPDATE public.booking_pages SET places = 5 WHERE id = ${pam.page}`).rejects.toMatchObject({ constraint_name: 'booking_pages_needs_approval' })
      // Turning it off, or on, changes nothing for what's already booked.
      const { bookingId } = await ask()
      await sql`UPDATE public.booking_pages SET needs_approval = false WHERE id = ${pam.page}`
      const plain = await bookCall(await pub(), input('2031-06-13T10:00:00Z', 'free@example.com'), { answers: [] }, now)
      expect(plain.ok && (await saved(plain.bookingId))).toMatchObject({ status: 'confirmed', needs_approval: false })
      expect((await saved(bookingId)).status).toBe('requested')
      await sql`UPDATE public.booking_pages SET needs_approval = true WHERE id = ${pam.page}`
      expect(plain.ok && (await rescheduleBooking(plain.bookingId, new Date('2031-06-13T14:00:00Z'), now))).toEqual({ ok: true })
    })

    it('shows a request, not a booking, on someone else’s website', async () => {
      const { starts } = await availableStarts((await pub()).page, new Date(), new Date(Date.now() + 14 * 86_400_000))
      const form = new FormData()
      for (const [k, v] of Object.entries({ start: starts[0].toISOString(), name: 'Gus', email: 'gus@example.com', phone: '+1 555 010 0000', timezone: 'UTC' })) form.set(k, v)
      const { booked } = await bookAction(pam.slug, pam.pageSlug, true, {}, form)
      expect(booked).toMatchObject({ request: { answerBy: expect.any(Date) }, booking: { locationDetail: null } })
      expect(JSON.stringify(booked)).not.toContain('Secret number')
    })
  })

  describe('booking for a guest (D-106)', () => {
    let hana: Person
    let ren: Person
    beforeAll(async () => {
      hana = await person('Hana Sato')
      ren = await person('Ren Cho')
      // What guests get is stricter: two days' notice, one a day, a week ahead, and a price.
      await sql`UPDATE public.booking_pages SET min_notice_minutes = 2880, window_days = 7, max_per_day = 1, price_cents = 5000, location_type = 'phone' WHERE id = ${hana.page}`
    })
    afterEach(async () => {
      await sql`DELETE FROM public.bookings WHERE business_id = ${hana.account}`
      await sql`UPDATE public.booking_pages SET needs_approval = false, places = NULL WHERE id = ${hana.page}`
    })
    const pub = async () => (await findPublicPage(hana.slug, hana.pageSlug))!
    const input = (at: string, email = 'gus@example.com') => ({ start: at, name: 'Gus', email, phone: '+1 555 010 0000', notes: '', timezone: '', website: '' }) as Parameters<typeof bookCall>[1]
    const add = async (at: string, email?: string, by = hana.id) => bookCall(await pub(), input(at, email), { answers: [], addedBy: { userId: by } }, now)
    const added = async (...args: Parameters<typeof add>) => { const r = await add(...args); if (!r.ok) throw new Error(r.reason); return r.bookingId }

    it('takes any free time, whatever guests are limited to, and asks nobody to pay', async () => {
      const free = (await timesToBook((await pub()).page, undefined, now)).starts.map((d) => d.toISOString())
      expect(free).toContain('2031-06-02T11:00:00.000Z')
      expect(free).toContain('2031-07-15T10:00:00.000Z')
      const id = await added('2031-06-02T11:00:00Z')
      expect(await saved(id)).toMatchObject({ status: 'confirmed', added_by: hana.id, payment_status: 'not_required', price_cents: null, stripe_account_id: null, guest_timezone: null, needs_approval: false })
      expect(outside.checkout).not.toHaveBeenCalled()
      // A second one the same day, though guests would only get one.
      await added('2031-06-02T12:00:00Z')
      await added('2031-07-15T10:00:00Z', 'far@example.com')
      // But never on top of another booking, or in the past.
      expect(await add('2031-06-02T11:00:00Z', 'late@example.com')).toEqual({ ok: false, reason: 'taken' })
      expect(await add('2031-06-02T07:00:00Z')).toEqual({ ok: false, reason: 'taken' })
      expect((await timesToBook((await pub()).page, undefined, now)).starts.map((d) => d.toISOString())).not.toContain('2031-06-02T11:00:00.000Z')
    })

    it('can go outside the usual hours, but never on top of something else (D-163)', async () => {
      const anyTime = async (at: string, email?: string) => bookCall(await pub(), input(at, email), { answers: [], addedBy: { userId: hana.id, anyHours: true } }, now)
      const free = async (any: boolean) => (await timesToBook((await pub()).page, undefined, now, any)).starts.map((d) => d.toISOString())
      // Monday at 9 PM and Sunday, for someone who works weekdays 9 to 5, and takes Wednesday evening off.
      const [evening, sunday, off] = ['2031-06-02T21:00:00.000Z', '2031-06-08T03:30:00.000Z', '2031-06-04T20:00:00.000Z']
      await sql`INSERT INTO public.availability_time_off (user_id, starts_at, ends_at) VALUES (${hana.id}, '2031-06-04T19:10:00Z', '2031-06-04T22:00:00Z')`
      expect((await free(false)).filter((s) => [evening, sunday, off].includes(s))).toEqual([])
      expect((await free(true)).filter((s) => [evening, sunday, off].includes(s))).toEqual([evening, sunday])
      // All the usual ones too, and on the hour or half past.
      const all = new Set(await free(true))
      expect((await free(false)).filter((s) => !all.has(s))).toEqual([])
      expect([...all].filter((s) => !/:[03]0:00/.test(s))).toEqual([])
      // Only when asked.
      expect(await add(evening)).toEqual({ ok: false, reason: 'taken' })
      expect(await anyTime(off)).toEqual({ ok: false, reason: 'taken' })
      const both = await Promise.all([anyTime(evening, 'a@example.com'), anyTime(evening, 'b@example.com')])
      expect(both.filter((r) => r.ok)).toHaveLength(1)
      expect(await free(true)).not.toContain(evening)
      expect(await anyTime('2031-06-01T21:00:00Z')).toEqual({ ok: false, reason: 'taken' })
      await sql`DELETE FROM public.availability_time_off WHERE user_id = ${hana.id}`
    })

    it('lets only one of two people booking the same time at once have it', async () => {
      const both = await Promise.all([add('2031-06-03T10:00:00Z', 'a@example.com'), add('2031-06-03T10:00:00Z', 'b@example.com')])
      expect(both.filter((r) => r.ok)).toHaveLength(1)
    })

    it('sends the guest the usual confirmation, and a link that works', async () => {
      const id = await added('2031-06-04T10:00:00Z')
      const email = emailTo('gus@example.com')!
      expect(email.subject).toContain('Booked: ')
      expect(email.text).toContain('Reschedule or cancel: ')
      expect(email.text).not.toMatch(/\$|paid/)
      expect(await rescheduleBooking(id, new Date('2031-06-05T10:00:00Z'), now)).toEqual({ ok: true })
      expect(await cancelBooking(id, 'guest', now)).toEqual({ ok: true, refund: 'not_paid', refundFailed: false })
    })

    it('says who booked it, and only emails a host who booked it themselves to update their calendar', async () => {
      await added('2031-06-04T10:00:00Z')
      // No Google Calendar here, so the file in this email is how it gets on theirs.
      expect(emailTo(hana.email)).toMatchObject({ text: expect.stringContaining('You booked this for Gus.'), attachments: [expect.anything()] })
      outside.sendEmail.mockClear()
      await added('2031-06-05T10:00:00Z', undefined, ren.id)
      expect(emailTo(hana.email)!.text).toContain('Ren Cho booked this for Gus.')

      await connectGoogle(hana)
      outside.createBookingEvent.mockResolvedValue({ id: 'evt_added', meetLink: null })
      outside.sendEmail.mockClear()
      await added('2031-06-06T10:00:00Z')
      expect(outside.sendEmail.mock.calls.map((c) => c[0])).not.toContain(hana.email)
      await sql`DELETE FROM public.calendar_accounts WHERE user_id = ${hana.id}`
      outside.createBookingEvent.mockReset()
    })

    it('doesn’t ask the host to approve their own booking, but keeps the time they agreed to', async () => {
      await sql`UPDATE public.booking_pages SET needs_approval = true WHERE id = ${hana.page}`
      const id = await added('2031-06-04T10:00:00Z')
      expect(await saved(id)).toMatchObject({ status: 'confirmed', needs_approval: true, approved_at: now })
      expect(emailTo('gus@example.com')!.text).toContain('Cancel this booking: ')
      expect(await rescheduleBooking(id, new Date('2031-06-05T10:00:00Z'), now)).toEqual({ ok: false, reason: 'closed' })
    })

    it('gives them a place at a group event, up to the last one', async () => {
      await sql`UPDATE public.booking_pages SET places = 2 WHERE id = ${hana.page}`
      const [a, b] = [await added('2031-06-04T10:00:00Z', 'a@example.com'), await added('2031-06-04T10:00:00Z', 'b@example.com')]
      const [first, second] = [await saved(a), await saved(b)]
      expect(second.session_id).toBe(first.session_id)
      expect([first.added_by, (await saved(first.session_id as string)).added_by]).toEqual([hana.id, null])
      expect(await add('2031-06-04T10:00:00Z', 'c@example.com')).toEqual({ ok: false, reason: 'taken' })
    })

    it('gives it to the person chosen when a team takes turns', async () => {
      const biz = await as(sql, hana.id, async (tx) => (await tx<{ id: string }[]>`SELECT public.create_business('Turns', 'turns') AS id`)[0].id)
      await sql`UPDATE public.businesses SET timezone = 'UTC' WHERE id = ${biz}`
      const [{ id: page }] = await sql`INSERT INTO public.booking_pages (business_id, slug, title, duration_minutes, location_type) VALUES (${biz}, 'chat', 'Chat', 30, 'phone') RETURNING id`
      const members: string[] = []
      for (const p of [ren, await person('Sol Vega')]) {
        const [m] = await sql`INSERT INTO public.memberships (business_id, user_id, role, coaches) VALUES (${biz}, ${p.id}, 'coach', true) RETURNING id`
        await sql`INSERT INTO public.booking_page_hosts (booking_page_id, business_id, membership_id) VALUES (${page}, ${biz}, ${m.id})`
        members.push(m.id)
      }
      const turns = (await findPublicPage('turns', 'chat'))!
      const to = async (host: string | undefined, at: string) => bookCall(turns, input(at), { answers: [], addedBy: { userId: hana.id, host } }, now)
      for (const at of ['2031-06-04T10:00:00Z', '2031-06-04T11:00:00Z', '2031-06-04T12:00:00Z']) expect(await to(members[1], at)).toMatchObject({ ok: true })
      expect([...(await sql`SELECT DISTINCT host_membership_id AS host FROM public.bookings WHERE business_id = ${biz}`)]).toEqual([{ host: members[1] }])
      // They're busy now, even though someone else isn't.
      expect(await to(members[1], '2031-06-04T10:00:00Z')).toEqual({ ok: false, reason: 'taken' })
      expect((await timesToBook(turns.page, members[1], now)).starts.map((d) => d.toISOString())).not.toContain('2031-06-04T10:00:00.000Z')
      expect((await timesToBook(turns.page, undefined, now)).starts.map((d) => d.toISOString())).toContain('2031-06-04T10:00:00.000Z')
      expect(await to(undefined, '2031-06-04T10:00:00Z')).toMatchObject({ ok: true })
      await sql`DELETE FROM public.businesses WHERE id = ${biz}`
    })
  })

  describe('group events (D-102)', () => {
    let gia: Person
    beforeAll(async () => {
      gia = await person('Gia Bell')
      await sql`UPDATE public.booking_pages SET title = 'Class', places = 3, min_notice_minutes = 0, window_days = 60 WHERE id = ${gia.page}`
      await sql`INSERT INTO public.stripe_accounts (business_id, stripe_account_id, livemode, charges_enabled) VALUES (${gia.account}, 'acct_gia', false, true)`
    })
    afterEach(async () => {
      await sql`DELETE FROM public.bookings WHERE business_id = ${gia.account}`
      await sql`DELETE FROM public.calendar_accounts WHERE user_id = ${gia.id}`
      await sql`UPDATE public.booking_pages SET places = 3, price_cents = NULL, max_per_day = NULL, location_type = 'phone' WHERE id = ${gia.page}`
      for (const f of [outside.createBookingEvent, outside.updateBookingEvent, outside.deleteBookingEvent, outside.refund]) f.mockReset()
      outside.sendEmail.mockReset().mockResolvedValue(true)
    })
    const ten = '2031-06-04T10:00:00Z'
    const pub = async (who = gia) => (await findPublicPage(who.slug, who.pageSlug))!
    const take = async (name: string, start = ten) => bookCall(await pub(), { start, name, email: `${name.toLowerCase()}@example.com`, phone: '', notes: '', timezone: 'UTC' } as Parameters<typeof bookCall>[1], { answers: [] }, now)
    const took = async (name: string, start = ten) => { const r = await take(name, start); if (!r.ok) throw new Error(r.reason); return r }
    const left = async (start = ten) => (await groupStarts((await pub()).page, new Date(start), new Date(start), now)).left.get(Date.parse(start))
    const sessions = async () => (await sql`SELECT * FROM public.bookings WHERE business_id = ${gia.account} AND places IS NOT NULL ORDER BY starts_at, created_at`) as unknown as (Record<string, unknown> & { id: string; status: string })[]
    /** Long lines in a calendar file are wrapped. */
    const unfold = (text: string) => text.replace(/\r\n /g, '')
    const fileFor = (to: string) => unfold(emailTo(to)!.attachments![0].content)
    const everythingTo = (to: string) => outside.sendEmail.mock.calls.filter((c) => c[0] === to).map((c) => { const m = c[1] as EmailMessage; return m.subject + m.text + m.html + (m.attachments ?? []).map((a) => unfold(a.content)).join('') }).join('\n')

    it('lets guests share a time until it’s full, and holds the host’s time once', async () => {
      expect(await left()).toBe(3)
      const first = await took('Ann')
      expect(await left()).toBe(2)
      await took('Bob')
      await took('Cal')
      expect(await left()).toBeUndefined()
      expect(await take('Dee')).toEqual({ ok: false, reason: 'taken' })
      const [session, ...more] = await sessions()
      expect(more).toEqual([])
      expect(session).toMatchObject({ status: 'confirmed', places: 3, guest_email: null, guest_name: 'a group', main_booking_id: null })
      expect(await saved(first.bookingId)).toMatchObject({ session_id: session.id, places: null, host_user_id: gia.id })
      // An ordinary booking can't share any of that time, whoever tries to make it.
      await expect(book(gia, '2031-06-04T10:15:00Z')).rejects.toThrow('bookings_no_overlap')
      // Nor can the session be moved onto a booking.
      await book(gia, '2031-06-04T13:00:00Z')
      await expect(sql`UPDATE public.bookings SET starts_at = '2031-06-04T13:00:00Z', ends_at = '2031-06-04T13:30:00Z' WHERE id = ${session.id}`).rejects.toThrow('bookings_no_overlap')
      // Times that only partly overlap the session aren't offered.
      expect(await left('2031-06-04T10:15:00Z')).toBeUndefined()
    })

    it('gives the last place to one person, however many ask at the same moment', async () => {
      // Nobody is there yet, so they all try to start the session.
      const results = await Promise.all(['Ann', 'Bob', 'Cal', 'Dee', 'Eve'].map((n) => take(n)))
      expect(results.filter((r) => r.ok)).toHaveLength(3)
      expect(results.filter((r) => !r.ok)).toEqual([{ ok: false, reason: 'taken' }, { ok: false, reason: 'taken' }])
      expect(await sessions()).toHaveLength(1)

      // And from two separate connections: the second waits for the first, then finds the session full.
      const [session] = await sessions()
      await cancelBooking((results.find((r) => r.ok) as { bookingId: string }).bookingId, 'guest', now)
      const place = (db: postgres.Sql | postgres.TransactionSql, name: string) => db`INSERT INTO public.bookings (business_id, booking_page_id, host_membership_id, host_user_id, title, starts_at, ends_at, guest_name, guest_email, location_type, session_id)
        VALUES (${gia.account}, ${gia.page}, ${gia.host}, ${gia.id}, 'Class', ${ten}, '2031-06-04T10:30:00Z', ${name}, ${`${name}@example.com`}, 'phone', ${session.id})`
      const other = postgres(DB_URL!, { max: 1, onnotice: () => {} })
      try {
        let waiting: Promise<unknown> | undefined
        await other.begin(async (tx) => {
          await place(tx, 'fay')
          waiting = place(sql, 'gil').then(() => 'in', (error: { code?: string }) => error.code)
          await new Promise((resolve) => setTimeout(resolve, 200))
        })
        expect(await waiting).toBe('23P01')
      } finally {
        await other.end()
      }
    })

    it('never tells a guest about the others, and always tells the host', async () => {
      await connectGoogle(gia)
      await sql`UPDATE public.booking_pages SET location_type = 'google_meet' WHERE id = ${gia.page}`
      outside.createBookingEvent.mockResolvedValue({ id: 'ev-class', meetUrl: 'https://meet.google.com/cla-ss' })
      outside.updateBookingEvent.mockResolvedValue(true)
      const ann = await took('Ann')
      const bob = await took('Bob')
      // One event for everyone, without guests on it: Google would show them each other.
      expect(outside.createBookingEvent).toHaveBeenCalledOnce()
      expect(outside.createBookingEvent.mock.calls[0][2]).toMatchObject({ summary: 'Class (1 of 3)', attendees: [], meet: true })
      expect(outside.updateBookingEvent.mock.lastCall![3]).toMatchObject({ summary: 'Class (2 of 3)', attendees: [], description: expect.stringContaining('Ann <ann@example.com>\nBob <bob@example.com>') })
      expect(emailTo('bob@example.com')!.text).toContain('https://meet.google.com/cla-ss')
      expect(emailTo('bob@example.com')!.text).toContain('Cancel your place')
      expect(fileFor('bob@example.com')).toContain('mailto:bob@example.com')
      expect(emailTo(gia.email)!.text).toContain('Places taken: 2 of 3')

      expect(await cancelBooking(ann.bookingId, 'guest', now)).toMatchObject({ ok: true })
      expect(outside.updateBookingEvent.mock.lastCall![3]).toMatchObject({ summary: 'Class (1 of 3)', description: expect.not.stringContaining('Ann') })
      expect(emailTo(gia.email)!).toMatchObject({ subject: 'Cancelled: Class with Ann', text: expect.stringContaining('1 of 3 places are taken') })
      const [{ id }] = await sessions()
      expect(await cancelBooking(id, 'business', now, 'Snowed in')).toMatchObject({ ok: true })
      expect(emailTo('bob@example.com')!.text).toContain('Snowed in')
      expect(everythingTo('ann@example.com')).not.toMatch(/bob/i)
      expect(everythingTo('bob@example.com')).not.toMatch(/\bann\b|ann@/i)
      // Guests get no page about the session itself, or about anyone else's place.
      expect(await bookingView(id)).toBeNull()
      expect(JSON.stringify(await bookingView(bob.bookingId))).not.toMatch(/ann@/i)
      expect(await guestCalendarFile(id)).toBeNull()
    })

    it('frees a place when a guest cancels, and the time when nobody is left', async () => {
      await connectGoogle(gia)
      outside.createBookingEvent.mockResolvedValue({ id: 'ev-class', meetUrl: null })
      outside.updateBookingEvent.mockResolvedValue(true)
      const [ann, bob] = [await took('Ann'), await took('Bob')]
      await cancelBooking(ann.bookingId, 'guest', now)
      expect(await left()).toBe(2)
      expect(outside.deleteBookingEvent).not.toHaveBeenCalled()
      // Guests can't move a place, or cancel the session.
      expect(await rescheduleBooking(bob.bookingId, new Date('2031-06-04T14:00:00Z'), now)).toEqual({ ok: false, reason: 'closed' })
      expect(await cancelBooking((await sessions())[0].id, 'guest', now)).toEqual({ ok: false })
      await cancelBooking(bob.bookingId, 'guest', now)
      expect((await sessions())[0]).toMatchObject({ status: 'cancelled', cancelled_by: 'guest', calendar_retry_at: null })
      expect(outside.deleteBookingEvent).toHaveBeenCalledOnce()
      expect(emailTo(gia.email)!.text).toContain('this time is free again')
      expect(await left()).toBe(3)
      await book(gia, ten)
    })

    it('calls off the whole session at once, refunding everyone who paid', async () => {
      await sql`UPDATE public.booking_pages SET price_cents = 2000 WHERE id = ${gia.page}`
      outside.refund.mockResolvedValue({})
      for (const name of ['Ann', 'Bob', 'Cal']) {
        outside.checkout.mockResolvedValueOnce({ id: `cs_${name}`, url: 'https://checkout.stripe.com/x' })
        await took(name)
      }
      expect((await sessions())[0]).toMatchObject({ status: 'pending_payment', price_cents: null, payment_status: 'not_required' })
      expect(await confirmPaidCheckout('cs_Ann', 'pi_ann')).toHaveProperty('confirmed')
      expect(await confirmPaidCheckout('cs_Bob', 'pi_bob')).toHaveProperty('confirmed')
      const [{ id, status }] = await sessions()
      expect(status).toBe('confirmed')
      expect(await cancelBooking(id, 'business', now)).toEqual({ ok: true, refund: 'full', refundFailed: false })
      expect(outside.refund.mock.calls.map((c) => (c[0] as { payment_intent: string }).payment_intent).sort()).toEqual(['pi_ann', 'pi_bob'])
      const places = await sql`SELECT guest_name, status, payment_status FROM public.bookings WHERE session_id = ${id} ORDER BY guest_name`
      expect([...places]).toEqual([
        { guest_name: 'Ann', status: 'cancelled', payment_status: 'refunded' },
        { guest_name: 'Bob', status: 'cancelled', payment_status: 'refunded' },
        { guest_name: 'Cal', status: 'expired', payment_status: 'pending' },
      ])
      // Cal was still paying. If the money arrives anyway, it goes back.
      expect(await confirmPaidCheckout('cs_Cal', 'pi_cal')).toMatchObject({ refundLate: { paymentIntentId: 'pi_cal' } })
      expect(emailTo('cal@example.com')).toBeUndefined()
      expect(await cancelBooking(id, 'business', now)).toEqual({ ok: false })
    })

    it('holds a place while someone pays, and lets it go if they don’t', async () => {
      await sql`UPDATE public.booking_pages SET price_cents = 2000, places = 2 WHERE id = ${gia.page}`
      outside.checkout.mockResolvedValueOnce({ id: 'cs_one', url: 'https://checkout.stripe.com/x' }).mockResolvedValueOnce({ id: 'cs_two', url: 'https://checkout.stripe.com/x' })
      const ann = await took('Ann')
      await took('Bob')
      expect(await take('Cal')).toEqual({ ok: false, reason: 'taken' })
      await releaseHold(ann.bookingId)
      expect(await left()).toBe(1)
      const later = new Date(now.getTime() + 40 * 60_000)
      await expireOldHolds(later)
      expect((await sessions())[0].status).toBe('expired')
      await book(gia, ten)
      await sql`DELETE FROM public.bookings WHERE business_id = ${gia.account}`

      // Holds that ran out don't keep others out, even before the clean-up.
      outside.checkout.mockResolvedValueOnce({ id: 'cs_three', url: 'https://checkout.stripe.com/x' }).mockResolvedValueOnce({ id: 'cs_four', url: 'https://checkout.stripe.com/x' })
      await took('Ann')
      const again = await bookCall(await pub(), { start: ten, name: 'Dee', email: 'dee@example.com', phone: '', notes: '', timezone: 'UTC' } as Parameters<typeof bookCall>[1], { answers: [] }, later)
      expect(again.ok).toBe(true)
      expect((await sessions()).map((s) => s.status)).toEqual(['expired', 'pending_payment'])
    })

    it('counts a session once towards the day’s limit, and follows a new number of places', async () => {
      await sql`UPDATE public.booking_pages SET max_per_day = 1 WHERE id = ${gia.page}`
      await took('Ann')
      await took('Bob')
      expect(await take('Cal', '2031-06-04T14:00:00Z')).toEqual({ ok: false, reason: 'taken' })
      await sql`UPDATE public.booking_pages SET places = 2 WHERE id = ${gia.page}`
      expect(await left()).toBeUndefined()
      await sql`UPDATE public.booking_pages SET places = 4 WHERE id = ${gia.page}`
      expect(await left()).toBe(2)
      await took('Cal')
      expect((await sessions())[0].places).toBe(4)
    })

    it('works for several hosts, and changes hosts for everyone at once', async () => {
      const biz = await as(sql, gia.id, async (tx) => (await tx<{ id: string }[]>`SELECT public.create_business('Studio', 'studio') AS id`)[0].id)
      await sql`UPDATE public.businesses SET timezone = 'UTC' WHERE id = ${biz}`
      const [page] = await sql`INSERT INTO public.booking_pages (business_id, slug, title, duration_minutes, location_type, location_detail, needs_everyone, min_notice_minutes, window_days, places) VALUES (${biz}, 'yoga', 'Yoga', 60, 'in_person', 'Studio 1', true, 0, 60, 5) RETURNING id`
      const team: { id: string; person: Person }[] = []
      for (const name of ['Hal Hart', 'Ida Ives', 'Jon Jay']) {
        const p = await person(name)
        const [m] = await sql`INSERT INTO public.memberships (business_id, user_id, role, coaches) VALUES (${biz}, ${p.id}, 'coach', true) RETURNING id`
        team.push({ id: m.id, person: p })
      }
      for (const t of team.slice(0, 2)) await sql`INSERT INTO public.booking_page_hosts (booking_page_id, business_id, membership_id) VALUES (${page.id}, ${biz}, ${t.id})`
      const yoga = async (name: string) => bookCall((await findPublicPage('studio', 'yoga'))!, { start: ten, name, email: `${name.toLowerCase()}@example.com`, phone: '', notes: '', timezone: 'UTC' } as Parameters<typeof bookCall>[1], { answers: [] }, now)
      expect((await yoga('Ann')).ok && (await yoga('Bob')).ok).toBe(true)
      // Both hosts' time is held, by the session's row and one for the other host.
      const rows = await sql`SELECT host_user_id, main_booking_id, session_id FROM public.bookings WHERE business_id = ${biz} AND session_id IS NULL`
      expect(new Set(rows.map((r) => r.host_user_id))).toEqual(new Set(team.slice(0, 2).map((t) => t.person.id)))
      for (const t of team.slice(0, 2)) {
        await expect(book(t.person, ten)).rejects.toThrow('bookings_no_overlap')
        expect(emailTo(t.person.email)!.text).toContain('Places taken: 2 of 5')
      }
      expect(emailTo('ann@example.com')!.text).toMatch(/With: (Hal Hart and Ida Ives|Ida Ives and Hal Hart)/)

      // One of them leaves the team: it goes ahead with the other.
      outside.sendEmail.mockClear()
      expect(await releaseMember(team[0].id, now)).toMatchObject({ withoutThem: 1, cancelled: 0, total: 1 })
      expect(emailTo('ann@example.com')!.text).toContain('With: Ida Ives')
      expect(emailTo('bob@example.com')!.text).toContain('Hal Hart can’t make')
      const places = await sql`SELECT host_user_id, refund_cutoff_hours FROM public.bookings WHERE business_id = ${biz} AND session_id IS NOT NULL`
      expect([...places]).toEqual(Array(2).fill({ host_user_id: team[1].person.id, refund_cutoff_hours: 0 }))
      // Then Ida leaves too, and Jon takes it over, guests and all.
      expect(await releaseMember(team[1].id, now, [team[2].id])).toMatchObject({ cancelled: 0, total: 1 })
      expect([...(await sql`SELECT DISTINCT host_user_id FROM public.bookings WHERE business_id = ${biz}`)]).toEqual([{ host_user_id: team[2].person.id }])
      expect(emailTo(team[2].person.email)!.text).toContain('Ann <ann@example.com>, Bob <bob@example.com>')
      expect(everythingTo('ann@example.com')).not.toMatch(/bob/i)
      // With nobody to take it, it's cancelled for everyone.
      expect(await releaseMember(team[2].id, now)).toMatchObject({ cancelled: 1, total: 1 })
      expect(emailTo('bob@example.com')!.subject).toContain('Cancelled: Yoga')
      expect([...(await sql`SELECT DISTINCT status FROM public.bookings WHERE business_id = ${biz}`)]).toEqual([{ status: 'cancelled' }])
    })
  })

  describe('emails that couldn’t be sent (D-123)', () => {
    const HOUR = 3600_000
    // A weekday morning, two to four days from now: inside everyone's usual hours.
    const start = new Date(Date.now() + 48 * HOUR)
    start.setUTCHours(10, 0, 0, 0)
    while ([0, 6].includes(start.getUTCDay())) start.setUTCDate(start.getUTCDate() + 1)
    let kai: Person
    /** Resend, as our own code reaches it: `full` is the free plan's daily limit. */
    const resend = { full: true, got: [] as { to: string; subject: string; text: string; files: number; key: string }[] }
    const waiting = async () => (await sql`SELECT key, recipient FROM public.unsent_emails ORDER BY key`).map((row) => `${row.key.split(':')[0]} ${row.recipient}`)
    const sent = () => resend.got.map((e) => `${e.key.split(':')[0]} ${e.to}`).sort()
    const later = (hours: number) => new Date(Date.now() + hours * HOUR)
    const booked = async (over?: Parameters<typeof book>[2]) => {
      const id = await book(kai, start.toISOString(), over)
      await afterConfirmed(id)
      return id
    }
    beforeAll(async () => {
      kai = await person('Kai Lund')
      process.env.RESEND_API_KEY = 'test-key'
      const real = await vi.importActual<typeof import('@/lib/email/server')>('@/lib/email/server')
      outside.sendEmail.mockImplementation(real.sendEmail as never)
      outside.deliverEmail.mockImplementation(real.deliverEmail as never)
      vi.stubGlobal('fetch', async (_url: string, init: { headers: Record<string, string>; body: string }) => {
        if (resend.full) return new Response('{"statusCode":429,"name":"daily_quota_exceeded"}', { status: 429 })
        const { to, subject, text, attachments } = JSON.parse(init.body)
        resend.got.push({ to: to[0], subject, text, files: attachments?.length ?? 0, key: init.headers['idempotency-key'] })
        return new Response('{}')
      })
      vi.spyOn(console, 'error').mockImplementation(() => undefined)
    })
    beforeEach(() => { resend.full = true; resend.got = [] })
    afterEach(async () => { await sql`DELETE FROM public.bookings WHERE host_user_id = ${kai.id}` })
    afterAll(() => {
      vi.unstubAllGlobals()
      vi.mocked(console.error).mockRestore()
      delete process.env.RESEND_API_KEY
      outside.sendEmail.mockReset().mockResolvedValue(true)
      outside.deliverEmail.mockReset().mockResolvedValue('sent')
    })

    it('keeps confirmations and sends them once we can, exactly once', async () => {
      const id = await booked()
      expect((await saved(id)).status).toBe('confirmed')
      expect(await waiting()).toEqual(['confirm gus@example.com', `host-new ${kai.email}`])
      // Still full: it stops at the first, and nothing is lost.
      expect(await sendUnsentEmails()).toEqual({ sent: 0, dropped: 0, failed: 1 })
      expect(await waiting()).toHaveLength(2)
      // Two runs at the same moment don't both send one.
      resend.full = false
      const runs = await Promise.all([sendUnsentEmails(later(1)), sendUnsentEmails(later(1))])
      expect(runs[0].sent + runs[1].sent).toBe(2)
      expect(sent()).toEqual(['confirm gus@example.com', `host-new ${kai.email}`])
      // As it would have been at the time, calendar file and all.
      expect(resend.got.find((e) => e.to === 'gus@example.com')).toMatchObject({ subject: expect.stringContaining('Chat'), text: expect.stringContaining('/m/'), files: 1, key: `confirm:${id}` })
      expect(await waiting()).toEqual([])
      expect(await sendUnsentEmails(later(2))).toEqual({ sent: 0, dropped: 0, failed: 0 })
    })

    it('lets the others go first when one still can’t be sent', async () => {
      await booked()
      const [first] = await sql`SELECT key FROM public.unsent_emails ORDER BY next_try_at, key LIMIT 1`
      await sendUnsentEmails()
      resend.full = false
      await sendUnsentEmails(later(1))
      expect(resend.got.map((e) => e.key)).toHaveLength(2)
      expect(resend.got[1].key).toBe(first.key)
    })

    it('only says how things are now', async () => {
      // Moved, then cancelled, all before any email could go out.
      const id = await booked()
      expect(await rescheduleBooking(id, new Date(start.getTime() + HOUR))).toEqual({ ok: true })
      expect(await waiting()).toEqual(['confirm gus@example.com', `host-moved ${kai.email}`, `host-new ${kai.email}`, 'moved gus@example.com'])
      expect(await cancelBooking(id, 'guest')).toMatchObject({ ok: true })
      resend.full = false
      expect(await sendUnsentEmails(later(1))).toEqual({ sent: 2, dropped: 4, failed: 0 })
      expect(sent()).toEqual(['cancel gus@example.com', `host-cancel ${kai.email}`])
      expect(await waiting()).toEqual([])
    })

    it('doesn’t promise a meeting link that has come since', async () => {
      const id = await booked({ location: 'google_meet' })
      expect(await waiting()).toHaveLength(2)
      await sql`UPDATE public.bookings SET location_detail = 'https://meet.google.com/abc' WHERE id = ${id}`
      resend.full = false
      expect(await sendUnsentEmails(later(1))).toEqual({ sent: 0, dropped: 2, failed: 0 })
    })

    it('gives up once the meeting has started, or after three days', async () => {
      await booked()
      resend.full = false
      expect(await sendUnsentEmails(new Date(start.getTime() + 60_000))).toEqual({ sent: 0, dropped: 2, failed: 0 })
      resend.full = true
      await sql`DELETE FROM public.bookings WHERE host_user_id = ${kai.id}`
      await booked()
      await sql`UPDATE public.unsent_emails SET created_at = now() - interval '4 days'`
      expect(await sendUnsentEmails(later(1))).toEqual({ sent: 0, dropped: 2, failed: 0 })
      expect(resend.got).toEqual([])
    })

    it('keeps them from everyone else, and deletes them with the booking', async () => {
      const id = await booked()
      await expect(as(sql, kai.id, (tx) => tx`SELECT 1 FROM public.unsent_emails`)).rejects.toThrow(/permission denied/)
      await expect(as(sql, null, (tx) => tx`DELETE FROM public.unsent_emails`)).rejects.toThrow(/permission denied/)
      await sql`DELETE FROM public.bookings WHERE id = ${id}`
      expect(await waiting()).toEqual([])
    })
  })

  describe('client links (D-137, D-138)', () => {
    let lea: Person
    let other: Person
    beforeAll(async () => {
      lea = await person('Lea Coach')
      other = await person('Otto Else')
      await sql`UPDATE public.booking_pages SET min_notice_minutes = 0, location_type = 'in_person' WHERE id = ${lea.page}`
    })
    afterEach(async () => {
      await sql`DELETE FROM public.bookings WHERE business_id = ${lea.account}`
      await sql`DELETE FROM public.booking_pages WHERE business_id = ${lea.account} AND for_client_link`
      await sql`DELETE FROM public.stripe_accounts WHERE business_id = ${lea.account}`
      await sql`UPDATE public.booking_pages SET unlisted = false WHERE id = ${lea.page}`
    })
    const settings: ClientLinkDetails['settings'] = { title: 'Coaching session', durationMinutes: 30, locationType: 'in_person', minNoticeMinutes: 0, windowDays: 60 }
    const make = (sessions: number | null = 8, own: Partial<ClientLinkDetails['settings']> = {}) =>
      makeClientLink(lea.account, lea.id, { guestName: 'Ada Client', guestEmail: 'ada@example.com', sessions, settings: { ...settings, ...own }, host: { id: lea.host, people: [], everyone: false } })
    const get = async (id: string) => (await clientLink(id))!
    const pubOf = async (id: string) => (await clientLinkPage(await get(id)))!
    const input = (start: string) => ({ start, name: 'Ada Client', email: 'ada@example.com', phone: '', notes: '', timezone: 'UTC', website: '' })
    const use = async (id: string, start: string, at = now) => bookCall(await pubOf(id), input(start), { answers: [], clientLinkId: id }, at)
    const used = async (id: string, start: string) => { const r = await use(id, start); if (!r.ok) throw new Error(r.reason); return r.bookingId }
    const left = async (id: string) => (await get(id)).left
    const tokenOf = (id: string) => clientLinkUrl(id)!.split('/c/')[1]
    const sells = () => sql`INSERT INTO public.stripe_accounts (business_id, stripe_account_id, livemode, charges_enabled) VALUES (${lea.account}, 'acct_lea', false, true)`
    const submit = (token: string, start: Date, more: Record<string, string> = {}) => {
      const form = new FormData()
      for (const [k, v] of Object.entries({ start: start.toISOString(), name: 'Mallory', email: 'mallory@example.com', timezone: 'UTC', ...more })) form.set(k, v)
      return bookWithClientLink(token, {}, form)
    }
    const openTimes = async (id: string) => (await availableStarts((await pubOf(id)).page, new Date(), new Date(Date.now() + 14 * 86_400_000))).starts

    it('books every session, weeks ahead, and then no more', async () => {
      const id = await make()
      // Eight at once is more than one guest can usually hold.
      const days = ['06-03', '06-10', '06-17', '06-24', '07-01', '07-08', '07-15', '07-22']
      const ids = []
      for (const day of days) ids.push(await used(id, `2031-${day}T10:00:00Z`))
      expect(await saved(ids[7])).toMatchObject({ status: 'confirmed', client_link_id: id, price_cents: null, payment_status: 'not_required', needs_approval: false, guest_name: 'Ada Client', title: 'Coaching session' })
      expect(outside.checkout).not.toHaveBeenCalled()
      expect(await left(id)).toBe(0)
      expect(await use(id, '2031-07-23T10:00:00Z')).toEqual({ ok: false, reason: 'sessions' })
      expect((await comingUpOn(id, now)).map((b) => b.start.toISOString().slice(5, 10))).toEqual(days)
    })

    describe('one-off meetings (D-167)', () => {
      const oneOff = (own: Partial<ClientLinkDetails['settings']> = {}) =>
        makeClientLink(lea.account, lea.id, { oneOff: true, guestName: null, guestEmail: null, sessions: 1, settings: { ...settings, ...own }, host: { id: lea.host, people: [], everyone: false } })
      const at = (day: string, from: string, to: string) => ({ start: `2031-06-${day}T${from}:00.000Z`, end: `2031-06-${day}T${to}:00.000Z` })
      const book = async (id: string, start: string, email = 'gus@example.com') => bookCall(await pubOf(id), { ...input(start), name: 'Gus Guest', email }, { answers: [], clientLinkId: id, oneOff: true }, now)

      it('can be booked once, by whoever comes first, and again only if that’s cancelled', async () => {
        const id = await oneOff()
        const all = await Promise.all(['09:00', '10:00', '11:00'].map((t, i) => book(id, `2031-06-03T${t}:00Z`, `g${i}@example.com`)))
        expect(all.filter((r) => r.ok)).toHaveLength(1)
        const first = (all.find((r) => r.ok) as { bookingId: string }).bookingId
        expect((await bookedWith([id], now)).get(id)).toMatchObject({ id: first, guest: 'Gus Guest', status: 'confirmed' })
        expect(await book(id, '2031-06-04T10:00:00Z')).toEqual({ ok: false, reason: 'sessions' })
        expect(emailTo(lea.email)!.text).toContain('your one-off link')
        // Nothing about sessions, for either of them.
        for (const to of [lea.email, (await saved(first)).guest_email]) expect(emailTo(to)!.text).not.toMatch(/sessions? left|next session|Client link/)
        await cancelBooking(first, 'guest', now)
        expect((await book(id, '2031-06-04T10:00:00Z')).ok).toBe(true)
      })

      it('is offered at the times picked for it, whatever the usual hours, and never when they’re busy or off', async () => {
        // A Saturday morning, and an evening.
        const id = await oneOff({ openTimes: [at('07', '08:00', '10:00'), at('10', '19:00', '20:00')] })
        const starts = async () => (await availableStarts((await pubOf(id)).page, now, new Date('2031-07-02'), now)).starts.map((d) => d.toISOString().slice(8, 16))
        expect(await starts()).toEqual(['07T08:00', '07T08:30', '07T09:00', '07T09:30', '10T19:00', '10T19:30'])
        expect(await book(id, '2031-06-03T10:00:00Z')).toEqual({ ok: false, reason: 'taken' })
        await sql`INSERT INTO public.availability_time_off (user_id, starts_at, ends_at) VALUES (${lea.id}, '2031-06-10T00:00Z', '2031-06-11T00:00Z')`
        expect(await starts()).toEqual(['07T08:00', '07T08:30', '07T09:00', '07T09:30'])
        await sql`DELETE FROM public.availability_time_off WHERE user_id = ${lea.id}`
        const r = await book(id, '2031-06-07T09:00:00Z') as { bookingId: string }
        expect(r).toMatchObject({ ok: true })
        // The guest can move it to another of the times. The host can too, or to their usual hours.
        expect(await rescheduleBooking(r.bookingId, new Date('2031-06-04T10:00:00Z'), now)).toEqual({ ok: false, reason: 'taken' })
        expect(await rescheduleBooking(r.bookingId, new Date('2031-06-10T19:30:00Z'), now)).toEqual({ ok: true })
        expect(await rescheduleBooking(r.bookingId, new Date('2031-06-07T08:00:00Z'), now, { userId: lea.id })).toEqual({ ok: true })
        expect(await rescheduleBooking(r.bookingId, new Date('2031-06-04T10:00:00Z'), now, { userId: lea.id })).toEqual({ ok: true })
      })

      it('asks for a name and email, and ends on the usual confirmation page', async () => {
        const id = await oneOff()
        const token = tokenOf(id)
        const [start] = await openTimes(id)
        const send = (more: Record<string, string>) => {
          const form = new FormData()
          for (const [k, v] of Object.entries({ start: start.toISOString(), timezone: 'UTC', ...more })) form.set(k, v)
          return bookOneOff(token, {}, form)
        }
        expect(await send({})).toMatchObject({ errors: { name: expect.any(String), email: expect.any(String) } })
        // The two kinds of link can't be mixed up.
        expect(await submit(token, start)).toEqual({ message: 'This link isn’t valid.' })
        expect(await bookOneOff(tokenOf(await make()), {}, new FormData())).toEqual({ message: 'This link isn’t valid.' })
        await expect(send({ name: 'Gus Guest', email: 'gus@example.com' })).rejects.toMatchObject({ digest: expect.stringMatching(/\/meeting-[0-9a-f]+\/booked\//) })
        expect(await send({ name: 'Ola Late', email: 'ola@example.com' })).toMatchObject({ taken: true, message: 'Someone has just booked this meeting.' })
      })

      it('goes back to the confirmation page after paying, and to its own link without', async () => {
        await sells()
        const id = await oneOff({ priceCents: 5000 })
        outside.checkout.mockResolvedValueOnce({ id: 'cs_one', url: 'https://checkout.stripe.com/c/pay/cs_one' })
        expect(await book(id, '2031-06-03T10:00:00Z')).toMatchObject({ ok: true })
        const params = outside.checkout.mock.calls.at(-1)![0] as { success_url: string; cancel_url: string }
        expect(params.success_url).toMatch(/\/meeting-[0-9a-f]+\/booked\/[0-9a-f-]+\?session_id=/)
        expect(params.cancel_url).toContain(`/c/${tokenOf(id)}?payment=cancelled`)
        expect((await bookedWith([id], now)).get(id)?.status).toBe('pending_payment')
      })

      it('keeps to its own list, and the database keeps to one booking', async () => {
        const [id, theirs] = [await oneOff(), await make()]
        expect((await clientLinksFor(lea.account, undefined, true)).map((l) => l.id)).toEqual([id])
        expect((await clientLinksFor(lea.account)).map((l) => l.id)).toEqual([theirs])
        await expect(sql`UPDATE public.client_links SET sessions = 2 WHERE id = ${id}`).rejects.toThrow(/client_links_one_off/)
        await expect(sql`UPDATE public.client_links SET guest_name = null WHERE id = ${theirs}`).rejects.toThrow(/client_links_one_off/)
        await expect(sql`UPDATE public.booking_pages SET open_times = '[]' WHERE id = ${lea.page}`).rejects.toThrow(/booking_pages_open_times/)
      })
    })

    it('can have no limit', async () => {
      const id = await make(null)
      for (const day of ['03', '04', '05', '06']) await used(id, `2031-06-${day}T10:00:00Z`)
      expect(await get(id)).toMatchObject({ total: null, left: null, used: 4 })
      await afterConfirmed((await comingUpOn(id, now))[0].id)
      expect(emailTo('ada@example.com')!.text).toContain(`Book your next session: ${clientLinkUrl(id)}`)
      expect(emailTo('ada@example.com')!.text).not.toContain('sessions left')
    })

    it('gives the last session to one booking, however many are made at the same moment', async () => {
      for (const maxPerDay of [null, 10]) {
        const id = await make(2, { maxPerDay })
        const all = await Promise.all(['09:00', '10:00', '11:00', '12:00', '13:00'].map((t) => use(id, `2031-06-0${maxPerDay ? 4 : 3}T${t}:00Z`)))
        expect(all.filter((r) => r.ok)).toHaveLength(2)
        expect(all.filter((r) => !r.ok)).toEqual(Array(3).fill({ ok: false, reason: 'sessions' }))
        expect(await left(id)).toBe(0)
      }
    })

    it('gives a cancelled session back, and moving one uses nothing', async () => {
      const id = await make(1)
      const first = await used(id, '2031-06-03T10:00:00Z')
      expect(await rescheduleBooking(first, new Date('2031-07-15T10:00:00Z'), now)).toEqual({ ok: true })
      expect(await rescheduleBooking(first, new Date('2031-08-15T10:00:00Z'), now)).toEqual({ ok: false, reason: 'taken' })
      expect(await left(id)).toBe(0)
      await cancelBooking(first, 'guest', now)
      expect(await left(id)).toBe(1)
      expect(emailTo('ada@example.com')!.text).toContain('It’s back on your link: you have 1 session left.')
      const second = await used(id, '2031-06-04T10:00:00Z')
      await cancelBooking(second, 'business', now)
      expect(await left(id)).toBe(1)
    })

    it('stops when the host turns it off or lowers the number, and keeps what’s booked', async () => {
      const id = await make(3)
      const first = await used(id, '2031-06-03T10:00:00Z')
      await sql`UPDATE public.client_links SET sessions = 1 WHERE id = ${id}`
      expect(await use(id, '2031-06-04T10:00:00Z')).toEqual({ ok: false, reason: 'sessions' })
      await sql`UPDATE public.client_links SET sessions = 5, ended_at = now() WHERE id = ${id}`
      expect(await use(id, '2031-06-04T10:00:00Z')).toEqual({ ok: false, reason: 'sessions' })
      expect((await saved(first)).status).toBe('confirmed')
      expect(await rescheduleBooking(first, new Date('2031-06-05T10:00:00Z'), now)).toEqual({ ok: true })
    })

    it('follows its own rules: hours, how far ahead, how many a day, and busy times', async () => {
      // Tuesdays from 18:00 to 20:00, when Lea isn't usually open, and only a week ahead.
      const id = await make(8, { hours: [{ day: 2, start: 1080, end: 1200 }], windowDays: 7, maxPerDay: 1 })
      expect(await use(id, '2031-06-03T10:00:00Z')).toEqual({ ok: false, reason: 'taken' })
      expect(await use(id, '2031-06-10T18:00:00Z')).toEqual({ ok: false, reason: 'taken' })
      await used(id, '2031-06-03T18:00:00Z')
      expect(await use(id, '2031-06-03T19:00:00Z')).toEqual({ ok: false, reason: 'taken' })
      // Another client's link has its own daily limit, and can't have the same time.
      const second = await make(8, { hours: [{ day: 2, start: 1080, end: 1200 }], maxPerDay: 1 })
      expect(await use(second, '2031-06-03T18:00:00Z')).toEqual({ ok: false, reason: 'taken' })
      expect((await use(second, '2031-06-03T19:00:00Z')).ok).toBe(true)
      expect([await left(id), await left(second)]).toEqual([7, 7])
    })

    it('ends after its last day, where the host is', async () => {
      const id = await make(8, { bookableUntil: new Date('2031-06-05T00:00:00Z') })
      expect(lastDayOf(await get(id))).toBe('June 4, 2031')
      expect(await use(id, '2031-06-05T09:00:00Z')).toEqual({ ok: false, reason: 'taken' })
      const last = await used(id, '2031-06-04T10:00:00Z')
      expect(await rescheduleBooking(last, new Date('2031-06-05T10:00:00Z'), now)).toEqual({ ok: false, reason: 'taken' })
      expect([isOver(await get(id), new Date('2031-06-04T23:59:00Z')), isOver(await get(id), new Date('2031-06-05T00:00:00Z'))]).toEqual([false, true])
      expect(await use(id, '2031-06-05T10:00:00Z', new Date('2031-06-05T08:00:00Z'))).toEqual({ ok: false, reason: 'taken' })
    })

    it('can charge for each session, and keeps it while they pay', async () => {
      await sells()
      const id = await make(1, { priceCents: 9000 })
      const r = await use(id, '2031-06-03T10:00:00Z')
      expect(r).toMatchObject({ ok: true, checkoutUrl: 'https://checkout.stripe.com/c/pay/cs_embed' })
      const booking = (r as { bookingId: string }).bookingId
      // Stripe sends them back to their own link, because nothing else opens it.
      const params = outside.checkout.mock.calls.at(-1)![0] as { success_url: string; cancel_url: string }
      expect(params.success_url).toBe(`${clientLinkUrl(id)}?booked=${booking}&session_id={CHECKOUT_SESSION_ID}`)
      expect(params.cancel_url).toBe(`${clientLinkUrl(id)}?payment=cancelled&hold=${booking}`)
      const usedNow = async () => (await sql`SELECT count(*)::int AS n FROM public.bookings WHERE client_link_id = ${id} AND (status = 'confirmed' OR hold_expires_at > ${now})`)[0].n
      expect(await usedNow()).toBe(1)
      // Paying for the last one uses it, and giving up gives it back.
      expect(await use(id, '2031-06-04T10:00:00Z')).toEqual({ ok: false, reason: 'sessions' })
      await releaseHold(booking)
      expect(await left(id)).toBe(1)
      outside.checkout.mockResolvedValueOnce({ id: 'cs_ada', url: 'https://checkout.stripe.com/c/pay/cs_ada' })
      expect((await use(id, '2031-06-04T10:00:00Z')).ok).toBe(true)
      await confirmPaidCheckout('cs_ada', 'pi_ada')
      expect(await left(id)).toBe(0)
    })

    it('can wait for the host’s yes, and gives the session back after a no', async () => {
      const id = await make(1, { needsApproval: true })
      const asked = await used(id, '2031-06-03T10:00:00Z')
      expect(await comingUpOn(id, now)).toMatchObject([{ id: asked, status: 'requested' }])
      expect(await use(id, '2031-06-04T10:00:00Z')).toEqual({ ok: false, reason: 'sessions' })
      await closeRequest(asked, 'business', undefined, lea.id)
      expect(await left(id)).toBe(1)
      // “Choose another time” goes to their link, not the public page.
      const email = [...outside.sendEmail.mock.calls, ...outside.deliverEmail.mock.calls].findLast((c) => c[0] === 'ada@example.com')![1] as EmailMessage
      expect(email.text).toContain(clientLinkUrl(id))
    })

    it('lets the client choose a length, but only one on offer', async () => {
      const id = await make(8, { lengths: [{ minutes: 30, priceCents: null }, { minutes: 60, priceCents: null }] })
      const [start] = await openTimes(id)
      expect(await submit(tokenOf(id), start, { minutes: '45' })).toMatchObject({ taken: true })
      await expect(submit(tokenOf(id), start, { minutes: '60' })).rejects.toMatchObject({ digest: expect.stringContaining('?booked=') })
      const [b] = await sql`SELECT ends_at - starts_at = interval '60 minutes' AS hour FROM public.bookings WHERE client_link_id = ${id}`
      expect(b.hour).toBe(true)
    })

    it('tells the client what’s left and where to book it, and the people they bring nothing of it', async () => {
      const id = await make(3, { allowOthers: true })
      const r = await bookCall(await pubOf(id), input('2031-06-03T10:00:00Z'), { answers: [], others: ['sam@example.com'], clientLinkId: id }, now)
      await afterConfirmed((r as { bookingId: string }).bookingId)
      const email = emailTo('ada@example.com')!
      expect(email.text).toContain('You have 2 of 3 sessions left.')
      expect(email.text).toContain(`Book your next session: ${clientLinkUrl(id)}`)
      expect(emailTo('sam@example.com')!.text).not.toMatch(/sessions left|\/c\//)
      expect(emailTo(lea.email)!.text).toContain('Client link: 2 of 3 sessions left')
      expect(emailTo(lea.email)!.text).not.toContain('/c/')
    })

    it('emails the link itself, with replies going to whoever sent it', async () => {
      const id = await make(8, { priceCents: 9000, bookableUntil: new Date('2031-09-01T00:00:00Z') })
      expect(await sendClientLink(await get(id), { fullName: 'Lea Coach', email: lea.email })).toBe(true)
      const [to, email, options] = outside.sendEmail.mock.calls.at(-1) as [string, EmailMessage, { replyTo: string }]
      expect([to, options.replyTo]).toEqual(['ada@example.com', lea.email])
      expect(email.subject).toBe('Book your 8 sessions with Lea Coach')
      expect(email.text).toContain(clientLinkUrl(id))
      expect(email.text).toContain('$90 each, paid when you book')
      expect(email.text).toContain('August 31, 2031')
    })

    it('only opens with its own link, and always books for the person it’s for', async () => {
      const id = await make(2)
      expect(clientLinkIdFromToken(tokenOf(id))).toBe(id)
      expect(clientLinkIdFromToken(manageUrl(id)!.split('/m/')[1])).toBeNull()
      expect(bookingIdFromToken(tokenOf(id))).toBeNull()

      const starts = await openTimes(id)
      expect(await submit(`${id}.nonsense`, starts[0])).toEqual({ message: 'This link isn’t valid.' })
      await expect(submit(tokenOf(id), starts[0])).rejects.toMatchObject({ digest: expect.stringContaining(`/c/${tokenOf(id)}?booked=`) })
      expect(await sql`SELECT guest_name, guest_email FROM public.bookings WHERE client_link_id = ${id}`).toEqual([{ guest_name: 'Ada Client', guest_email: 'ada@example.com' }])
      await sql`UPDATE public.client_links SET ended_at = now() WHERE id = ${id}`
      expect(await submit(tokenOf(id), starts[4])).toMatchObject({ taken: true, message: 'There are no sessions left to book with this link.' })
    })

    it('has settings nobody else can find, count or see', async () => {
      const id = await make()
      const { page } = await get(id)
      expect(await findPublicPage(lea.slug, page.slug)).toBeNull()
      expect((await listPublicPages(lea.slug))!.pages.map((p) => p.slug)).toEqual([lea.pageSlug])
      // On Free, one event type is all there's room for, and a link from before a refund isn't one.
      expect((await pagesInTheWay(lea.account))!.map((p) => p.id)).toEqual([lea.page])
      const see = (who: string) => as(sql, who, (tx) => tx`SELECT id FROM public.booking_pages WHERE id = ${page.id}`)
      expect(await see(lea.id)).toHaveLength(1)
      expect(await see(other.id)).toHaveLength(0)
      // Someone on the team who neither hosts nor manages can see event types, but not what a client agreed to.
      const mate = await createUser(sql, 'mate@example.com', 'Mate')
      const [{ id: seat }] = await sql`INSERT INTO public.memberships (business_id, user_id, role) VALUES (${lea.account}, ${mate}, 'coach') RETURNING id`
      expect(await as(sql, mate, (tx) => tx`SELECT id FROM public.booking_pages WHERE business_id = ${lea.account}`)).toEqual([{ id: lea.page }])
      await sql`DELETE FROM public.memberships WHERE id = ${seat}`
    })

    it('can be changed completely, without touching what’s booked or any event type', async () => {
      const id = await make(3)
      const first = await used(id, '2031-06-03T10:00:00Z')
      await changeClientLink(await get(id), { guestName: 'Ada Lovelace', guestEmail: 'lovelace@example.com', sessions: null, settings: { ...settings, title: 'Deep dive', durationMinutes: 90 } })
      expect(await get(id)).toMatchObject({ guestName: 'Ada Lovelace', guestEmail: 'lovelace@example.com', left: null, title: 'Deep dive', page: { durationMinutes: 90, hostMembershipId: lea.host } })
      expect(await saved(first)).toMatchObject({ title: 'Coaching session', guest_email: 'ada@example.com' })
      expect((await sql`SELECT title FROM public.booking_pages WHERE id = ${lea.page}`)[0].title).not.toBe('Deep dive')
      // Its host left, which turns it off. Choosing a host brings it back.
      await sql`UPDATE public.booking_pages SET active = false WHERE id = ${(await get(id)).page.id}`
      expect(await clientLinkPage(await get(id))).toBeNull()
      await changeClientLink(await get(id), { guestName: 'Ada', guestEmail: 'ada@example.com', sessions: 2, settings, host: { id: null, people: [{ id: lea.host }], everyone: false } })
      expect(await pubOf(id)).toMatchObject({ shared: true })
    })

    it('gives links made before it settings of their own, and leaves the event type alone', async () => {
      const migration = readFileSync(`${import.meta.dirname}/../../drizzle/0058_client_link_settings.sql`, 'utf8').split('--> statement-breakpoint').find((part) => part.includes('DO $$'))!
      await sql.begin(async (tx) => {
        await tx`DROP INDEX public.client_links_page_key`
        await tx`UPDATE public.booking_pages SET price_cents = 9000, needs_approval = true, window_days = 7, lengths = '[{"minutes": 30, "priceCents": 9000}, {"minutes": 60, "priceCents": 15000}]' WHERE id = ${lea.page}`
        const before = await tx`SELECT * FROM public.booking_pages WHERE id = ${lea.page}`
        const old = async (minutes: number | null) => (await tx`INSERT INTO public.client_links (business_id, booking_page_id, guest_name, guest_email, sessions, minutes) VALUES (${lea.account}, ${lea.page}, 'Ada', 'ada@example.com', 8, ${minutes}) RETURNING id`)[0].id as string
        const [one, two] = [await old(60), await old(null)]
        const [{ id: booking }] = await tx`INSERT INTO public.bookings (business_id, booking_page_id, client_link_id, host_membership_id, host_user_id, title, starts_at, ends_at, guest_name, guest_email, guest_timezone, location_type)
          VALUES (${lea.account}, ${lea.page}, ${one}, ${lea.host}, ${lea.id}, 'Chat', '2031-06-03T10:00:00Z', '2031-06-03T11:00:00Z', 'Ada', 'ada@example.com', 'UTC', 'phone') RETURNING id`
        // Running it twice changes nothing more.
        await tx.unsafe(migration)
        await tx.unsafe(migration)
        const pages = await tx`SELECT l.id AS link, l.ended_at, p.* FROM public.client_links l JOIN public.booking_pages p ON p.id = l.booking_page_id WHERE l.id IN (${one}, ${two}) ORDER BY p.duration_minutes DESC`
        expect(pages.map((p) => [p.link, p.duration_minutes])).toEqual([[one, 60], [two, 30]])
        for (const p of pages) expect(p).toMatchObject({ for_client_link: true, unlisted: true, active: true, price_cents: null, needs_approval: false, lengths: [], window_days: 60, host_membership_id: lea.host, ended_at: null })
        expect((await tx`SELECT booking_page_id FROM public.bookings WHERE id = ${booking}`)[0].booking_page_id).toBe(pages[0].id)
        expect(await tx`SELECT * FROM public.booking_pages WHERE id = ${lea.page}`).toEqual(before)
        await tx`CREATE UNIQUE INDEX client_links_page_key ON public.client_links (booking_page_id)`
        throw new Error('put it back')
      }).catch((error) => { if (error.message !== 'put it back') throw error })
    })

    it('is kept by the server, for its own business, and goes when the business does', async () => {
      const id = await make()
      for (const who of [lea.id, other.id, null]) await expect(as(sql, who, (tx) => tx`SELECT 1 FROM public.client_links`)).rejects.toThrow(/permission denied/)
      expect(await clientLinksFor(other.account)).toEqual([])
      expect(await clientLinksFor(lea.account, other.host)).toEqual([])
      expect((await clientLinksFor(lea.account, lea.host)).map((l) => l.id)).toEqual([id])
      // A booking outlives the link it was made with.
      const booking = await used(id, '2031-06-03T10:00:00Z')
      await sql`DELETE FROM public.client_links WHERE id = ${id}`
      expect(await saved(booking)).toMatchObject({ status: 'confirmed', client_link_id: null })
      const again = await make()
      await expect(sql.begin(async (tx) => {
        await tx`DELETE FROM public.bookings WHERE business_id = ${lea.account}`
        await tx`DELETE FROM public.businesses WHERE id = ${lea.account}`
        expect(await tx`SELECT 1 FROM public.client_links WHERE id = ${again}`).toHaveLength(0)
        throw new Error('put it back')
      })).rejects.toThrow('put it back')
    })

    it('leaves a hidden event type off the booking page, but still bookable with its link', async () => {
      const shown = async () => (await listPublicPages(lea.slug))!.pages.map((p) => p.slug)
      expect(await shown()).toContain(lea.pageSlug)
      await as(sql, lea.id, (tx) => tx`UPDATE public.booking_pages SET unlisted = true WHERE id = ${lea.page}`)
      expect(await shown()).not.toContain(lea.pageSlug)
      expect(await findPublicPage(lea.slug, lea.pageSlug)).not.toBeNull()
    })
  })

  describe('booking from another website (D-096)', () => {
    let emi: Person
    beforeAll(async () => { emi = await person('Emi Ross') })
    afterEach(async () => { await sql`DELETE FROM public.bookings WHERE host_user_id = ${emi.id}` })
    /** Books the first open time, as the page itself would. */
    const submit = async (embedded: boolean) => {
      const { page } = (await findPublicPage(emi.slug, emi.pageSlug))!
      const { starts } = await availableStarts(page, new Date(), new Date(Date.now() + 14 * 86_400_000))
      const form = new FormData()
      for (const [k, v] of Object.entries({ start: starts[0].toISOString(), name: 'Gus', email: 'gus@example.com', timezone: 'UTC' })) form.set(k, v)
      return bookAction(emi.slug, emi.pageSlug, embedded, {}, form)
    }

    it('confirms on the spot, because the other site’s visitors can’t be sent to our pages', async () => {
      const { booked } = await submit(true)
      expect(booked).toMatchObject({ email: 'gus@example.com', hostName: 'Emi Ross', booking: { guestTimezone: 'UTC', guestInvite: 'file' } })
      expect(booked!.manageUrl).toContain(`/m/${booked!.token}`)
      // Only what the page shows, not the whole booking.
      expect(Object.keys(booked!.booking).sort()).toEqual(['endsAt', 'guestInvite', 'guestTimezone', 'locationDetail', 'locationType', 'startsAt', 'title'])
      expect(outside.setCookie).not.toHaveBeenCalled()
    })

    it('still goes to the confirmation page on our own site', async () => {
      await expect(submit(false)).rejects.toMatchObject({ digest: expect.stringContaining(`/${emi.slug}/${emi.pageSlug}/booked/`) })
      expect(outside.setCookie).toHaveBeenCalledOnce()
    })

    it('counts the visit as one that booked (D-146)', async () => {
      browser.headers = { 'x-forwarded-for': '203.0.113.9', 'user-agent': 'Mozilla/5.0 (iPhone) Safari/605' }
      const { booked } = await submit(true).finally(() => { browser.headers = {} })
      expect(booked).toBeDefined()
      const [b] = await sql`SELECT id FROM public.bookings WHERE host_user_id = ${emi.id}`
      // It's counted in the background, so the guest doesn't wait.
      await vi.waitFor(async () => expect(await sql`SELECT booking_page_id, chose_time, booking_id FROM public.page_visits WHERE business_id = ${emi.account}`).toHaveLength(1))
      expect(await sql`SELECT booking_page_id, chose_time, booking_id FROM public.page_visits WHERE business_id = ${emi.account}`).toEqual([{ booking_page_id: emi.page, chose_time: true, booking_id: b.id }])
    })

    it('hands over Stripe’s page to open on its own when there’s something to pay', async () => {
      await sql`UPDATE public.booking_pages SET price_cents = 5000 WHERE id = ${emi.page}`
      await sql`INSERT INTO public.stripe_accounts (business_id, stripe_account_id, livemode, charges_enabled) VALUES (${emi.account}, 'acct_emi', false, true)`
      expect(await submit(true)).toEqual({ payUrl: 'https://checkout.stripe.com/c/pay/cs_embed', payPrice: expect.stringMatching(/^\$\d+/) })
      const [held] = await sql`SELECT status, price_cents FROM public.bookings WHERE host_user_id = ${emi.id}`
      expect(held).toEqual({ status: 'pending_payment', price_cents: 5000 })
      // Coming back from Stripe leads to our own pages, never the one for other sites.
      const sent = outside.checkout.mock.calls[0][0] as { success_url: string; cancel_url: string }
      expect(sent.success_url).toContain(`/${emi.slug}/${emi.pageSlug}/booked/`)
      expect(sent.cancel_url + sent.success_url).not.toContain('/embed/')
    })
  })
})
