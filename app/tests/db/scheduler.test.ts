import postgres from 'postgres'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { adminDb } from '@/db/server'
import type { EmailMessage } from '@/lib/booking/emails'
import { afterConfirmed, cancelBooking, guestCalendarFile, rescheduleBooking } from '@/lib/booking/server'
import { DB_URL, as, createUser, resetDatabase } from './helpers'

// The scheduler's server functions against a real database (D-087 on). Row-level security is in rls.test.ts.

// Nothing here may reach Google, or send email.
const outside = vi.hoisted(() => {
  process.env.GOOGLE_TOKEN_ENCRYPTION_KEY = 'A'.repeat(43) + '='
  return {
    createBookingEvent: vi.fn(), updateBookingEvent: vi.fn(), deleteBookingEvent: vi.fn(),
    busyTimes: vi.fn(async (..._args: unknown[]) => [] as { start: Date; end: Date }[]),
    sendEmail: vi.fn(async (..._args: unknown[]) => true), deliverEmail: vi.fn(async (..._args: unknown[]) => 'sent'),
  }
})
vi.mock('@/lib/google/calendar', async (original) => ({ ...(await original<object>()), createBookingEvent: outside.createBookingEvent, updateBookingEvent: outside.updateBookingEvent, deleteBookingEvent: outside.deleteBookingEvent, busyTimes: outside.busyTimes, recentBusyTimes: outside.busyTimes }))
vi.mock('@/lib/email/server', () => ({ isEmailConfigured: true, sendEmail: outside.sendEmail, deliverEmail: outside.deliverEmail }))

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
  const connectGoogle = (p: Person) => sql`INSERT INTO public.google_calendar_connections (user_id, google_email, google_sub, scopes, busy_calendar_ids, destination_calendar_id)
    VALUES (${p.id}, ${p.email}, ${`g-${p.slug}`}, '{}', '{primary}', 'primary')`
  const emailTo = (to: string) => outside.sendEmail.mock.calls.findLast((call) => call[0] === to)?.[1] as EmailMessage | undefined
  const now = new Date('2031-06-02T08:00:00Z') // a Monday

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
})
