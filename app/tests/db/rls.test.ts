import postgres from 'postgres'
import { randomUUID } from 'node:crypto'
import { drizzle } from 'drizzle-orm/postgres-js'
import * as schema from '@/db/schema'
import { assignClientPackage, recordClientPayment } from '@/lib/clients/finance'
import { cancelCoachingForDepartedHost, cancelUnpaidReservation, familyBookingContext, familyCanMove, finishCoachingSession, moveCoachingSession, reserveCoachingSeries, reserveCoachingSession } from '@/lib/clients/sessions'
import { familyCancellationOutcome } from '@/lib/clients/session-policy'
import { acceptInvitation, findInvitation, hashToken, sendInvitation } from '@/lib/team/invitations'
import { acceptFamilyInvite, revokeFamilyAccess, sendFamilyInvite, setFamilyPermissions } from '@/lib/family/invitations'
import { CardPaymentError, applyPackageRefund, cancelPaymentRequest, createPaymentRequest, findPaymentRequest, recordCardPayment } from '@/lib/clients/card-payments'
import { RESERVED_SLUGS } from '@/lib/booking/links'
import { NO_MEET_LINK, READY_MADE_NOTE } from '@/lib/booking/meeting'
import { adminDb } from '@/db/server'
import { POST } from '@/app/api/cron/reminders/route'
import { encryptSecret } from '@/lib/crypto'
import { calendarApi, withoutGoogleCalendar } from '@/lib/google/server'
import { LIMITS, allow, clearOldLimits } from '@/lib/rate-limit'
import { checkDeletion, deleteAccount } from '@/lib/account/server'
import { checkBookingPageLimit, checkCanInvite, pagesInTheWay, readPlan, swapActivePages, workspacePlan } from '@/lib/billing/server'
import { swapsWith } from '@/app/app/booking-pages/hosts'
import { refreshLicenses } from '@/lib/billing/license'
import { processStripeEvent } from '@/lib/stripe/events'
import type { EmailMessage } from '@/lib/booking/emails'
import { brandColorOf, afterBookingMoved, afterConfirmed, cancelBooking, expireOldHolds, findPublicPage, listPublicPages, rescheduleBooking, sendDueReminders, switchReadyMadeToMeet, turnedOffPage } from '@/lib/booking/server'
import { MAX_INQUIRIES_PER_BUSINESS_PER_HOUR, addInquiry, addInquiryNote, assignInquiry, convertInquiry, moveInquiry, recordFirstCallOutcome, reserveFirstCall, setNextAction, submitInquiry } from '@/lib/intake/server'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { DB_URL, as, createUser, resetDatabase } from './helpers'

// Nothing here may reach Google or Stripe, or send email.
const outside = vi.hoisted(() => {
  process.env.GOOGLE_TOKEN_ENCRYPTION_KEY = 'A'.repeat(43) + '='
  return { createBookingEvent: vi.fn(), updateBookingEvent: vi.fn(), sendEmail: vi.fn(async (..._args: unknown[]) => false), deliverEmail: vi.fn(async (..._args: unknown[]) => 'sent'), checkoutSession: vi.fn(), checkoutSessions: vi.fn(), expireSession: vi.fn(), subscriptions: vi.fn(), cancelSubscription: vi.fn() }
})
vi.mock('@/lib/google/calendar', async (original) => ({ ...(await original<object>()), createBookingEvent: outside.createBookingEvent, updateBookingEvent: outside.updateBookingEvent }))
vi.mock('@/lib/email/server', () => ({ isEmailConfigured: true, sendEmail: outside.sendEmail, deliverEmail: outside.deliverEmail }))
vi.mock('@/lib/stripe/server', () => ({ isStripeConfigured: true, stripeLivemode: false, webhookSecrets: [], stripe: () => ({ checkout: { sessions: { retrieve: outside.checkoutSession, list: outside.checkoutSessions, expire: outside.expireSession } }, subscriptions: { list: outside.subscriptions, cancel: outside.cancelSubscription } }) }))

// Runs only when TEST_DATABASE_URL points at a disposable Postgres database (CI provides one).
describe.skipIf(!DB_URL)('row-level security', () => {
  let sql: postgres.Sql
  let financeSql: postgres.Sql
  let eleni: string
  let marcus: string
  let outsider: string
  let willow: string

  beforeAll(async () => {
    // For server functions that open their own connection.
    process.env.DATABASE_URL = DB_URL!
    sql = postgres(DB_URL!, { max: 1, onnotice: () => {} })
    await resetDatabase(sql)
    eleni = await createUser(sql, 'eleni@example.com', 'Eleni Morgan')
    marcus = await createUser(sql, 'marcus@example.com', 'Marcus Hale')
    outsider = await createUser(sql, 'other@example.com', 'Other Owner')
    willow = await as(sql, eleni, async (tx) => {
      const [r] = await tx<{ id: string }[]>`SELECT public.create_business('Willow Coaching', 'willow-coaching') AS id`
      return r.id
    })
  })
  afterAll(async () => {
    await (adminDb() as unknown as { $client: postgres.Sql }).$client.end()
    await financeSql?.end()
    await sql?.end()
  })

  it('creates a profile for every new user', async () => {
    const [p] = await sql`SELECT full_name, email FROM public.profiles WHERE id = ${eleni}`
    expect(p).toEqual({ full_name: 'Eleni Morgan', email: 'eleni@example.com' })
  })

  it('keeps profile photos private and restricts each profile to its own folder', async () => {
    const path = `${eleni}/photo.png`
    await as(sql, eleni, (tx) => tx`INSERT INTO storage.objects (bucket_id, name) VALUES ('profile-photos', ${path})`)
    expect(await as(sql, eleni, (tx) => tx`UPDATE profiles SET avatar_path = ${path} WHERE id = ${eleni} RETURNING avatar_path`)).toEqual([{ avatar_path: path }])
    expect(await as(sql, eleni, (tx) => tx`SELECT name FROM storage.objects`)).toEqual([{ name: path }])
    expect(await as(sql, outsider, (tx) => tx`SELECT name FROM storage.objects`)).toEqual([])
    expect(await as(sql, null, (tx) => tx`SELECT name FROM storage.objects`)).toEqual([])
    expect(await as(sql, outsider, (tx) => tx`DELETE FROM storage.objects WHERE name = ${path} RETURNING name`)).toEqual([])
    await expect(as(sql, outsider, (tx) => tx`INSERT INTO storage.objects (bucket_id, name) VALUES ('profile-photos', ${eleni + '/other.png'})`)).rejects.toThrow(/row-level security/)
    await expect(as(sql, outsider, (tx) => tx`UPDATE profiles SET avatar_path = ${path} WHERE id = ${outsider}`)).rejects.toThrow(/profiles_avatar_path_owner/)
    expect(await as(sql, eleni, (tx) => tx`DELETE FROM storage.objects WHERE name = ${path} RETURNING name`)).toEqual([{ name: path }])
    await as(sql, eleni, (tx) => tx`UPDATE profiles SET avatar_path = null WHERE id = ${eleni}`)
  })

  it('lets only the owner set the account’s color, and only to a color (D-108)', async () => {
    const admin = await createUser(sql, 'color-admin@example.com', 'Color Admin')
    await sql`INSERT INTO public.memberships (business_id, user_id, role) VALUES (${willow}, ${admin}, 'admin')`
    const set = (who: string, color: string | null) => as(sql, who, (tx) => tx`UPDATE public.businesses SET brand_color = ${color} WHERE id = ${willow} RETURNING brand_color`)
    expect(await set(eleni, '#0f766e')).toEqual([{ brand_color: '#0f766e' }])
    expect(await set(admin, '#dc2626')).toEqual([])
    expect(await set(outsider, '#dc2626')).toEqual([])
    for (const bad of ['red', '#FFF', '#0f766e}body{display:none', '']) await expect(set(eleni, bad)).rejects.toThrow(/businesses_brand_color/)
    expect(await set(eleni, null)).toEqual([{ brand_color: null }])
    await sql`DELETE FROM public.memberships WHERE user_id = ${admin}` // later tests count Willow's team
  })

  it('lets only the owner manage the business logo and public profile (D-071)', async () => {
    const admin = await createUser(sql, 'logo-admin@example.com', 'Logo Admin')
    await sql`INSERT INTO public.memberships (business_id, user_id, role) VALUES (${willow}, ${admin}, 'admin')`
    const path = `${willow}/logo.png`
    await expect(as(sql, admin, (tx) => tx`INSERT INTO storage.objects (bucket_id, name) VALUES ('business-logos', ${path})`)).rejects.toThrow(/row-level security/)
    await expect(as(sql, outsider, (tx) => tx`INSERT INTO storage.objects (bucket_id, name) VALUES ('business-logos', ${path})`)).rejects.toThrow(/row-level security/)
    await expect(as(sql, eleni, (tx) => tx`INSERT INTO storage.objects (bucket_id, name) VALUES ('business-logos', 'not-a-business/logo.png')`)).rejects.toThrow(/row-level security/)
    await as(sql, eleni, (tx) => tx`INSERT INTO storage.objects (bucket_id, name) VALUES ('business-logos', ${path})`)
    expect(await as(sql, eleni, (tx) => tx`UPDATE public.businesses SET logo_path = ${path}, about = 'We coach.', website_url = 'https://willow.example' WHERE id = ${willow} RETURNING logo_path`)).toEqual([{ logo_path: path }])
    expect(await as(sql, admin, (tx) => tx`UPDATE public.businesses SET about = 'Changed' WHERE id = ${willow} RETURNING id`)).toEqual([])
    await expect(as(sql, eleni, (tx) => tx`UPDATE public.businesses SET logo_path = ${`${randomUUID()}/x.png`} WHERE id = ${willow}`)).rejects.toThrow(/businesses_logo_path_owner/)
    await expect(as(sql, eleni, (tx) => tx`UPDATE public.businesses SET website_url = 'javascript:alert(1)' WHERE id = ${willow}`)).rejects.toThrow(/businesses_website_url/)
    expect(await as(sql, admin, (tx) => tx`DELETE FROM storage.objects WHERE name = ${path} RETURNING name`)).toEqual([])
    expect(await as(sql, eleni, (tx) => tx`DELETE FROM storage.objects WHERE name = ${path} RETURNING name`)).toEqual([{ name: path }])
    await as(sql, eleni, (tx) => tx`UPDATE public.businesses SET logo_path = null, about = null, website_url = null WHERE id = ${willow}`)
    await sql`DELETE FROM public.memberships WHERE user_id = ${admin}` // later tests count Willow's team
  })

  it('shows members their workspace plan but lets only the server set it (D-072)', async () => {
    await sql`INSERT INTO public.workspace_subscriptions (business_id, livemode, plan, billing_interval, status, seats, stripe_subscription_id)
      VALUES (${willow}, false, 'team', 'year', 'active', 2, 'sub_TestWillow')`
    expect(await as(sql, eleni, (tx) => tx`SELECT plan, status FROM public.workspace_subscriptions`)).toEqual([{ plan: 'team', status: 'active' }])
    expect(await as(sql, outsider, (tx) => tx`SELECT plan FROM public.workspace_subscriptions`)).toEqual([])
    await expect(as(sql, null, (tx) => tx`SELECT plan FROM public.workspace_subscriptions`)).rejects.toThrow(/permission denied/)
    await expect(as(sql, eleni, (tx) => tx`UPDATE public.workspace_subscriptions SET status = 'active', seats = 999`)).rejects.toThrow(/permission denied/)
    await expect(as(sql, outsider, (tx) => tx`INSERT INTO public.workspace_subscriptions (business_id, livemode, source, plan, status)
      VALUES (${willow}, true, 'complimentary', 'team', 'active')`)).rejects.toThrow(/permission denied/)
    await expect(sql`INSERT INTO public.workspace_subscriptions (business_id, livemode, source, plan, status) VALUES (${willow}, true, 'stripe', 'solo', 'active')`).rejects.toThrow(/workspace_subscriptions_stripe_id/)
    await sql`DELETE FROM public.workspace_subscriptions WHERE business_id = ${willow}`
  })

  it('keeps platform billing customer links off the data API', async () => {
    await sql`INSERT INTO workspace_billing_customers (business_id, livemode, stripe_customer_id)
      VALUES (${willow}, false, 'cus_testWorkspace'), (${willow}, true, 'cus_liveWorkspace')`
    await expect(as(sql, eleni, (tx) => tx`SELECT stripe_customer_id FROM workspace_billing_customers`)).rejects.toThrow(/permission denied/)
    await expect(as(sql, eleni, (tx) => tx`UPDATE workspace_billing_customers SET stripe_customer_id = 'cus_other'`)).rejects.toThrow(/permission denied/)
    await expect(as(sql, null, (tx) => tx`SELECT stripe_customer_id FROM workspace_billing_customers`)).rejects.toThrow(/permission denied/)
  })

  it('makes the creator the owner of their new business', async () => {
    const rows = await as(sql, eleni, (tx) => tx`SELECT role, status, coaches, financial FROM public.memberships WHERE business_id = ${willow}`)
    expect(rows).toEqual([{ role: 'owner', status: 'active', coaches: true, financial: true }])
  })

  describe('reliability and limits (D-079)', () => {
    let rosa: string
    let account: string
    let host: string

    beforeAll(async () => {
      rosa = await createUser(sql, 'rosa@example.com', 'Rosa Diaz')
      account = await as(sql, rosa, async (tx) => (await tx<{ id: string }[]>`SELECT public.create_personal_account('Rosa Diaz', 'rosa-diaz', 'UTC') AS id`)[0].id)
      host = (await sql`SELECT id FROM public.memberships WHERE business_id = ${account}`)[0].id
      vi.spyOn(console, 'error').mockImplementation(() => undefined)
    })
    afterAll(async () => {
      vi.mocked(console.error).mockRestore()
      await sql`DELETE FROM public.businesses WHERE created_by = ${rosa}`
    })

    it('counts uses, stops at the limit, and starts again when the time is up', async () => {
      const max = LIMITS.bookingsPerEmail.max
      // All at once, so a check that isn't one step with its count would let extras through.
      const together = await Promise.all(Array.from({ length: max + 3 }, () => allow('bookingsPerEmail', 'jo@example.com')))
      expect(together.filter(Boolean)).toHaveLength(max)
      expect(await allow('bookingsPerEmail', 'sam@example.com')).toBe(true)
      expect(await allow('bookingsPerAddress', 'jo@example.com')).toBe(true)

      const rows = await sql`SELECT key FROM public.rate_limits`
      expect(rows).toHaveLength(3)
      expect(JSON.stringify(rows)).not.toContain('example.com')
      await expect(as(sql, rosa, (tx) => tx`SELECT * FROM public.rate_limits`)).rejects.toThrow(/permission denied/)
      await expect(as(sql, null, (tx) => tx`DELETE FROM public.rate_limits`)).rejects.toThrow(/permission denied/)

      await sql`UPDATE public.rate_limits SET resets_at = now() - interval '1 second' WHERE hits > ${max}`
      expect(await allow('bookingsPerEmail', 'jo@example.com')).toBe(true)
      expect((await sql`SELECT hits FROM public.rate_limits WHERE key LIKE 'bookingsPerEmail:%' ORDER BY hits`).map((x) => x.hits)).toEqual([1, 1])

      await sql`UPDATE public.rate_limits SET resets_at = now() - interval '1 second' WHERE key LIKE 'bookingsPerAddress:%'`
      await clearOldLimits()
      expect(await sql`SELECT key FROM public.rate_limits`).toHaveLength(2)
    })

    it('tries a reminder again when it couldn’t be sent, and never sends one twice', async () => {
      await sql`INSERT INTO public.workspace_subscriptions (business_id, livemode, source, plan, status) VALUES (${account}, false, 'complimentary', 'solo', 'active')`
      const now = new Date('2032-05-01T12:00:00Z')
      const book = async (hour: number, email: string, zone = 'Europe/Madrid') => (await sql`INSERT INTO public.bookings (business_id, host_membership_id, host_user_id, title, starts_at, ends_at, guest_name, guest_email, guest_timezone, location_type)
        VALUES (${account}, ${host}, ${rosa}, 'Chat', ${`2032-05-02T0${hour}:00:00Z`}, ${`2032-05-02T0${hour}:30:00Z`}, 'Guest', ${email}, ${zone}, 'phone') RETURNING id`)[0].id as string
      const ok = await book(1, 'ok@example.com')
      const busy = await book(2, 'busy@example.com')
      const broken = await book(3, 'broken@example.com')
      const bad = await book(4, 'bad-address@example.com')
      // Saved before time zones were checked. It used to stop every reminder after it.
      const oldZone = await book(5, 'old@example.com', 'Mars/Olympus')
      const reminded = async () => (await sql`SELECT id FROM public.bookings WHERE business_id = ${account} AND reminder_sent_at IS NOT NULL ORDER BY starts_at`).map((b) => b.id)
      const sentTo = () => outside.deliverEmail.mock.calls.map((call) => call[0])

      outside.deliverEmail.mockClear()
      outside.deliverEmail.mockImplementation(async (to) => {
        if (to === 'busy@example.com') return 'failed'
        if (to === 'broken@example.com') throw new Error('something unexpected')
        return to === 'bad-address@example.com' ? 'refused' : 'sent'
      })
      expect(await sendDueReminders(now)).toEqual({ sent: 2, failed: 2 })
      expect(sentTo()).toHaveLength(5)
      // One that will never be accepted isn't tried again.
      expect(await reminded()).toEqual([ok, bad, oldZone])

      outside.deliverEmail.mockClear()
      outside.deliverEmail.mockResolvedValue('sent')
      expect(await sendDueReminders(new Date(now.getTime() + 15 * 60_000))).toEqual({ sent: 2, failed: 0 })
      expect(sentTo()).toEqual(['busy@example.com', 'broken@example.com'])
      expect(await reminded()).toEqual([ok, busy, broken, bad, oldZone])

      // Two runs at the same moment share the work.
      await sql`UPDATE public.bookings SET reminder_sent_at = NULL, reminder_minutes = NULL WHERE business_id = ${account}`
      outside.deliverEmail.mockClear()
      await Promise.all([sendDueReminders(now), sendDueReminders(now)])
      expect(sentTo()).toHaveLength(5)
      await sql`DELETE FROM public.bookings WHERE business_id = ${account}`
    })

    it('frees times held by guests who never paid', async () => {
      const hold = async (day: number, expires: string) => (await sql`INSERT INTO public.bookings (business_id, host_membership_id, host_user_id, title, starts_at, ends_at, guest_name, guest_email, location_type, status, payment_status, price_cents, hold_expires_at)
        VALUES (${account}, ${host}, ${rosa}, 'Chat', ${`2033-05-0${day}T10:00:00Z`}, ${`2033-05-0${day}T10:30:00Z`}, 'Guest', 'g@example.com', 'phone', 'pending_payment', 'pending', 5000, ${expires}) RETURNING id`)[0].id
      const old = await hold(1, '2032-01-01T10:00:00Z')
      await hold(2, '2032-01-01T10:30:00Z')
      expect(await expireOldHolds(new Date('2032-01-01T10:15:00Z'))).toBe(1)
      expect((await sql`SELECT id FROM public.bookings WHERE business_id = ${account} AND status = 'expired'`).map((b) => b.id)).toEqual([old])
      await sql`DELETE FROM public.bookings WHERE business_id = ${account}`
    })

    it('keeps scheduled jobs apart, so one failing doesn’t stop the rest', async () => {
      const run = (secret: string) => POST(new Request('http://localhost/api/cron/reminders', { method: 'POST', headers: { authorization: `Bearer ${secret}` } }))
      vi.stubEnv('CRON_SECRET', 'test-secret')
      try {
        expect((await run('wrong')).status).toBe(401)
        await sql`INSERT INTO public.bookings (business_id, host_membership_id, host_user_id, title, starts_at, ends_at, guest_name, guest_email, location_type, status, payment_status, price_cents, hold_expires_at)
          VALUES (${account}, ${host}, ${rosa}, 'Chat', now() + interval '3 days', now() + interval '3 days 30 minutes', 'Guest', 'g@example.com', 'phone', 'pending_payment', 'pending', 5000, now() - interval '1 minute')`
        // Break only the unpaid reservations job.
        await sql`ALTER TABLE public.bookings RENAME COLUMN unpaid_cancellation_hours TO broken_for_test`
        const broken = await run('test-secret').finally(() => sql`ALTER TABLE public.bookings RENAME COLUMN broken_for_test TO unpaid_cancellation_hours`)
        expect(broken.status).toBe(500)
        expect(await broken.json()).toMatchObject({ ok: false, reservations: null, expiredHolds: 1 })
        const fine = await run('test-secret')
        expect(fine.status).toBe(200)
        expect(await fine.json()).toMatchObject({ ok: true, expiredHolds: 0 })
      } finally {
        vi.unstubAllEnvs()
        await sql`DELETE FROM public.bookings WHERE business_id = ${account}`
      }
    })

    it('tries once more when Google turns down a request, then tells the host once', async () => {
      const status = async () => (await sql`SELECT status FROM public.google_calendar_connections WHERE user_id = ${rosa}`)[0].status
      await sql`INSERT INTO public.google_calendar_connections (user_id, google_email, google_sub, scopes) VALUES (${rosa}, 'rosa@example.com', 'g-rosa', '{}')`
      await sql`INSERT INTO public.google_calendar_tokens (user_id, refresh_token_ciphertext) VALUES (${rosa}, ${encryptSecret('refresh', process.env.GOOGLE_TOKEN_ENCRYPTION_KEY!)})`
      let calendarStatuses: number[] = []
      let tokenOk = true
      const google = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
        if (String(url).includes('oauth2')) return tokenOk ? Response.json({ access_token: 'a', expires_in: 3600 }) : Response.json({ error: 'invalid_grant' }, { status: 400 })
        return Response.json({ fine: true }, { status: calendarStatuses.shift() ?? 200 })
      })
      try {
        outside.sendEmail.mockClear()
        // A stale access token is replaced without anyone noticing.
        calendarStatuses = [401, 200]
        expect(await calendarApi(rosa, '/test')).toEqual({ fine: true })
        expect(await status()).toBe('active')
        expect(outside.sendEmail).not.toHaveBeenCalled()

        // Access was removed at Google.
        calendarStatuses = [401]
        tokenOk = false
        await expect(calendarApi(rosa, '/test')).rejects.toThrow()
        await expect(calendarApi(rosa, '/test')).rejects.toThrow()
        expect(await status()).toBe('needs_reconnect')
        expect(outside.sendEmail).toHaveBeenCalledTimes(1)
        expect(outside.sendEmail.mock.calls[0][0]).toBe('rosa@example.com')
        expect((outside.sendEmail.mock.calls[0][1] as EmailMessage).text).toContain('/app/settings/integrations')
      } finally {
        google.mockRestore()
      }
    })
  })

  describe('bookings and archived event types (D-082)', () => {
    let vera: string
    let account: string
    let host: string
    let page: string
    const now = new Date('2031-06-02T08:00:00Z') // a Monday

    beforeAll(async () => {
      vera = await createUser(sql, 'vera@example.com', 'Vera Lind')
      account = await as(sql, vera, async (tx) => (await tx<{ id: string }[]>`SELECT public.create_personal_account('Vera Lind', 'vera-lind', 'UTC') AS id`)[0].id)
      const [row] = await sql`SELECT id, host_membership_id AS host FROM public.booking_pages WHERE business_id = ${account}`
      page = row.id
      host = row.host
    })
    afterAll(async () => {
      await sql`DELETE FROM public.businesses WHERE created_by = ${vera}`
    })
    const book = async (start: string) => (await sql`INSERT INTO public.bookings (business_id, booking_page_id, host_membership_id, host_user_id, title, starts_at, ends_at, guest_name, guest_email, guest_timezone, location_type)
      VALUES (${account}, ${page}, ${host}, ${vera}, 'Chat', ${start}, ${start}::timestamptz + interval '30 minutes', 'Gus', 'gus@example.com', 'UTC', 'phone') RETURNING id`)[0].id as string

    it('keeps an archived event type off and out of public view, while its bookings can still move', async () => {
      const booking = await book('2031-06-04T10:00:00Z')
      await expect(as(sql, vera, (tx) => tx`UPDATE public.booking_pages SET archived_at = now() WHERE id = ${page}`)).rejects.toThrow(/booking_pages_archived_off/)
      expect(await as(sql, outsider, (tx) => tx`UPDATE public.booking_pages SET archived_at = now(), active = false WHERE id = ${page} RETURNING id`)).toEqual([])
      expect(await as(sql, vera, (tx) => tx`UPDATE public.booking_pages SET archived_at = now(), active = false WHERE id = ${page} RETURNING id`)).toHaveLength(1)
      const [{ slug }] = await sql`SELECT slug FROM public.booking_pages WHERE id = ${page}`
      expect(await findPublicPage('vera-lind', slug)).toBeFalsy()
      expect((await listPublicPages('vera-lind'))?.pages ?? []).toEqual([])
      await expect(as(sql, vera, (tx) => tx`UPDATE public.booking_pages SET active = true WHERE id = ${page}`)).rejects.toThrow(/booking_pages_archived_off/)

      expect(await rescheduleBooking(booking, new Date('2031-06-05T11:00:00Z'), now)).toEqual({ ok: true })
      expect((await sql`SELECT starts_at FROM public.bookings WHERE id = ${booking}`)[0].starts_at).toEqual(new Date('2031-06-05T11:00:00Z'))

      await as(sql, vera, (tx) => tx`UPDATE public.booking_pages SET archived_at = NULL WHERE id = ${page}`)
      expect((await sql`SELECT active FROM public.booking_pages WHERE id = ${page}`)[0].active).toBe(false)
      await sql`DELETE FROM public.bookings WHERE id = ${booking}`
    })

    it('saves the host’s message when they cancel, emails it to the guest, and only cancels once', async () => {
      const booking = await book('2031-06-06T10:00:00Z')
      outside.sendEmail.mockClear()
      expect(await cancelBooking(booking, 'business', now, 'Something came up')).toMatchObject({ ok: true, refund: 'not_paid' })
      expect(await cancelBooking(booking, 'business', now, 'Again')).toEqual({ ok: false })
      expect(await as(sql, vera, (tx) => tx`SELECT status, cancelled_by, cancellation_note FROM public.bookings WHERE id = ${booking}`)).toEqual([{ status: 'cancelled', cancelled_by: 'business', cancellation_note: 'Something came up' }])
      expect(await as(sql, outsider, (tx) => tx`SELECT id FROM public.bookings WHERE id = ${booking}`)).toEqual([])
      expect(outside.sendEmail).toHaveBeenCalledTimes(1)
      expect(outside.sendEmail.mock.calls[0][0]).toBe('gus@example.com')
      expect((outside.sendEmail.mock.calls[0][1] as EmailMessage).text).toContain('Something came up')
      // A message belongs to a cancellation.
      const other = await book('2031-06-06T12:00:00Z')
      await expect(sql`UPDATE public.bookings SET cancellation_note = 'Hello' WHERE id = ${other}`).rejects.toThrow(/bookings_cancellation_note/)
    })
  })

  describe('Pro (D-083)', () => {
    let nora: string
    let account: string
    let host: string
    const plan = async () => (await workspacePlan(account)).plan
    const session = (id: string, more: Record<string, unknown> = {}) => ({
      id, mode: 'payment', status: 'complete', payment_status: 'paid', livemode: false, amount_total: 4900,
      metadata: { kind: 'license', business_id: account }, payment_intent: { id: `pi_${id}`, latest_charge: { refunded: false } }, ...more,
    })
    const send = (id: string, type: string, object: unknown, connected?: string) =>
      processStripeEvent({ id, type, account: connected, livemode: false, created: 1_900_000_000, data: { object } } as never)
    const buy = (event: string, s: ReturnType<typeof session>, connected?: string) => {
      outside.checkoutSession.mockResolvedValue(s)
      return send(event, 'checkout.session.completed', s, connected)
    }
    const refund = (event: string, id: string, refunded: boolean, connected?: string) => send(event, 'charge.refunded', { payment_intent: `pi_${id}`, refunded, amount_refunded: refunded ? 4900 : 1000 }, connected)
    const rows = () => sql`SELECT status, amount_cents, refunded_at IS NOT NULL AS refunded FROM public.licenses WHERE business_id = ${account} ORDER BY created_at`

    beforeAll(async () => {
      nora = await createUser(sql, 'nora@example.com', 'Nora Quist')
      account = await as(sql, nora, async (tx) => (await tx<{ id: string }[]>`SELECT public.create_personal_account('Nora Quist', 'nora-quist', 'UTC') AS id`)[0].id)
      host = (await sql`SELECT id FROM public.memberships WHERE business_id = ${account}`)[0].id
      await sql`UPDATE public.booking_pages SET active = true WHERE business_id = ${account}`
    })
    afterAll(async () => {
      await sql`DELETE FROM public.businesses WHERE created_by = ${nora}`
    })

    it('names what fills the free plan, and tells only the people who work there that a link is off (D-129)', async () => {
      const [on] = await sql<{ id: string; title: string; slug: string }[]>`SELECT id, title, slug FROM public.booking_pages WHERE business_id = ${account}`
      expect(await pagesInTheWay(account)).toEqual([{ id: on.id, title: on.title, hostMembershipId: host }])
      // Saving the one that's on is fine: it isn't in its own way.
      expect(await pagesInTheWay(account, on.id)).toBeNull()
      expect(await turnedOffPage('nora-quist', on.slug, nora)).toBeNull()
      await sql`UPDATE public.booking_pages SET active = false WHERE id = ${on.id}`
      try {
        expect(await pagesInTheWay(account)).toBeNull()
        expect(await turnedOffPage('nora-quist', on.slug, nora)).toEqual({ id: on.id, title: on.title, businessId: account })
        expect(await turnedOffPage('nora-quist', on.slug, outsider)).toBeNull()
        expect(await turnedOffPage('nora-quist', 'never-was', nora)).toBeNull()
      } finally {
        await sql`UPDATE public.booking_pages SET active = true WHERE id = ${on.id}`
      }
    })

    it('turns one on and the other off together, or changes nothing (D-130)', async () => {
      const [first] = await sql<{ id: string; title: string }[]>`SELECT id, title FROM public.booking_pages WHERE business_id = ${account}`
      const [second] = await sql<{ id: string }[]>`INSERT INTO public.booking_pages (business_id, host_membership_id, title, slug, duration_minutes, location_type, active) VALUES (${account}, ${host}, 'Second', 'second', 30, 'phone', false) RETURNING id`
      const on = async () => (await sql<{ id: string }[]>`SELECT id FROM public.booking_pages WHERE business_id = ${account} AND active`).map((r) => r.id)
      try {
        expect(await swapActivePages(account, second.id, first.id)).toBe(true)
        expect(await on()).toEqual([second.id])
        // An archived one can't be turned on, so the other has to stay on.
        await sql`UPDATE public.booking_pages SET archived_at = now() WHERE id = ${first.id}`
        expect(await swapActivePages(account, first.id, second.id)).toBe(false)
        expect(await on()).toEqual([second.id])
        // Nor can one be reached through another business.
        expect(await swapActivePages(willow, second.id, first.id)).toBe(false)

        // Only the person who can change the other one can have it turned off for them.
        const other = { id: second.id, title: 'Second', hostMembershipId: host }
        const as = (role: 'owner' | 'coach', id: string) => ({ id, role, coaches: true, financial: false, title: null })
        expect(swapsWith([other], as('owner', 'someone'))).toEqual(other)
        expect(swapsWith([other], as('coach', host))).toEqual(other)
        expect(swapsWith([other], as('coach', 'someone'))).toBeNull()
        expect(swapsWith([other, other], as('owner', host))).toBeNull()
        expect(swapsWith(null, as('owner', host))).toBeNull()
      } finally {
        await sql`DELETE FROM public.booking_pages WHERE id = ${second.id}`
        await sql`UPDATE public.booking_pages SET archived_at = null, active = true WHERE id = ${first.id}`
      }
    })

    it('turns Pro on once, however often Stripe tells us, and only for a real purchase', async () => {
      expect(await plan()).toBe('free')
      expect(await checkBookingPageLimit(account)).toContain('Pro')
      // Not paid; and a business can write anything on a session in its own Stripe account.
      await buy('evt_pro_unpaid', session('cs_unpaid', { payment_status: 'unpaid' }))
      await buy('evt_pro_open', session('cs_open', { status: 'open' }))
      await buy('evt_pro_forged', session('cs_forged'), 'acct_someone')
      expect(await rows()).toEqual([])

      const paid = session('cs_paid')
      outside.checkoutSession.mockResolvedValue(paid)
      // The same event twice at once, another event about the same purchase, and the buyer coming back.
      const results = await Promise.all([send('evt_pro_1', 'checkout.session.completed', paid), send('evt_pro_1', 'checkout.session.completed', paid)])
      expect(results.toSorted()).toEqual([false, true])
      await buy('evt_pro_2', paid)
      await sql`INSERT INTO public.workspace_billing_customers (business_id, livemode, stripe_customer_id) VALUES (${account}, false, 'cus_nora')`
      outside.checkoutSessions.mockResolvedValue({ data: [session('cs_later', { status: 'open' }), paid] })
      expect(await refreshLicenses(account)).toEqual(['cs_later'])
      expect(await rows()).toEqual([{ status: 'active', amount_cents: 4900, refunded: false }])

      expect(await workspacePlan(account)).toMatchObject({ plan: 'pro', seats: 1, bought: [{ amountCents: 4900 }], limits: { people: 1, bookingPages: null, reminders: true, hideBranding: true, feePercent: 0, zoom: true } })
      expect(await checkBookingPageLimit(account)).toBeNull()
    })

    it('keeps licenses away from the data API, even for their owner', async () => {
      await expect(as(sql, nora, (tx) => tx`SELECT * FROM public.licenses`)).rejects.toThrow(/permission denied/)
      await expect(as(sql, nora, (tx) => tx`INSERT INTO public.licenses (business_id, source, livemode) VALUES (${account}, 'complimentary', false)`)).rejects.toThrow(/permission denied/)
      await expect(as(sql, null, (tx) => tx`UPDATE public.licenses SET status = 'active'`)).rejects.toThrow(/permission denied/)
    })

    it('shows the host’s own color only while the account has Pro (D-108)', async () => {
      await as(sql, nora, (tx) => tx`UPDATE public.businesses SET brand_color = '#facc15' WHERE id = ${account}`)
      expect(await brandColorOf(account)).toBe('#facc15')
      await sql`UPDATE public.licenses SET livemode = true WHERE business_id = ${account}`
      expect(await brandColorOf(account)).toBeNull()
      await sql`UPDATE public.licenses SET livemode = false WHERE business_id = ${account}`
    })

    it('sends reminders, in the host’s color and without our name on them, only while the account has Pro', async () => {
      const now = new Date('2033-05-01T12:00:00Z')
      await sql`INSERT INTO public.bookings (business_id, host_membership_id, host_user_id, title, starts_at, ends_at, guest_name, guest_email, guest_timezone, location_type)
        VALUES (${account}, ${host}, ${nora}, 'Chat', '2033-05-02T09:00:00Z', '2033-05-02T09:30:00Z', 'Guest', 'guest@example.com', 'UTC', 'phone')`
      outside.deliverEmail.mockClear()
      outside.deliverEmail.mockResolvedValue('sent')
      await sql`UPDATE public.licenses SET livemode = true WHERE business_id = ${account}`
      expect(await sendDueReminders(now)).toEqual({ sent: 0, failed: 0 })
      expect(await plan()).toBe('free')
      await sql`UPDATE public.licenses SET livemode = false WHERE business_id = ${account}`
      expect(await sendDueReminders(now)).toEqual({ sent: 1, failed: 0 })
      expect((outside.deliverEmail.mock.calls[0][1] as EmailMessage).html).not.toContain('Sent by schedulefa.st')
      expect((outside.deliverEmail.mock.calls[0][1] as EmailMessage).html).toContain('background:#facc15;color:#000000;')
      await sql`DELETE FROM public.bookings WHERE business_id = ${account}`
    })

    it('ends Pro on a full refund, but not a partial one, and leaves what’s set up alone', async () => {
      await sql`INSERT INTO public.booking_pages (business_id, host_membership_id, title, slug, duration_minutes, location_type, active) VALUES (${account}, ${host}, 'Second', 'second', 30, 'phone', true)`
      await refund('evt_ref_part', 'cs_paid', false)
      await refund('evt_ref_other', 'cs_paid', true, 'acct_someone')
      expect(await plan()).toBe('pro')
      await refund('evt_ref_full', 'cs_paid', true)
      expect(await rows()).toEqual([{ status: 'refunded', amount_cents: 4900, refunded: true }])
      expect(await plan()).toBe('free')
      expect((await sql`SELECT count(*)::int AS n FROM public.booking_pages WHERE business_id = ${account} AND active`)[0].n).toBe(2)
      expect(await checkBookingPageLimit(account)).toContain('Pro')

      // Hearing about the old purchase again doesn't bring it back.
      await buy('evt_pro_late', session('cs_paid'))
      expect(await plan()).toBe('free')
      // Refunded before we ever heard it was bought.
      await buy('evt_pro_gone', session('cs_gone', { payment_intent: { id: 'pi_cs_gone', latest_charge: { refunded: true } } }))
      expect(await plan()).toBe('free')
      // Bought again, this time with a code that made it free.
      await buy('evt_pro_free', session('cs_free', { payment_status: 'no_payment_required', amount_total: 0, payment_intent: null }))
      expect(await workspacePlan(account)).toMatchObject({ plan: 'pro', bought: [{ amountCents: 0 }] })
    })

    it('is for personal accounts, and can be given away', async () => {
      await sql`INSERT INTO public.licenses (business_id, source, livemode) VALUES (${willow}, 'complimentary', false)`
      expect(await workspacePlan(willow)).toMatchObject({ plan: 'free', bought: [] })
      await sql`DELETE FROM public.licenses`
      await sql`INSERT INTO public.licenses (business_id, source, livemode) VALUES (${account}, 'complimentary', true)`
      expect(await workspacePlan(account)).toMatchObject({ plan: 'pro', bought: [] })
      await expect(sql`INSERT INTO public.licenses (business_id, source, livemode) VALUES (${account}, 'stripe', false)`).rejects.toThrow(/licenses_stripe_ids/)
    })

    it('doesn’t fail when the account was deleted before the payment arrived', async () => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
      await buy('evt_pro_deleted', session('cs_deleted', { metadata: { kind: 'license', business_id: randomUUID() } }))
      expect(log).toHaveBeenCalledWith(expect.stringContaining('cs_deleted'))
      log.mockRestore()
      expect(await sql`SELECT 1 FROM public.licenses WHERE stripe_checkout_session_id = 'cs_deleted'`).toHaveLength(0)
    })
  })

  describe('team seats (D-086)', () => {
    let tess: string
    let team: string
    const joiners: { id: string; email: string }[] = []
    const plan = () => readPlan(team)
    const people = async () => (await sql`SELECT count(*)::int AS n FROM public.memberships WHERE business_id = ${team} AND status = 'active'`)[0].n as number
    const session = (id: string, seats: unknown, cents: number, more: Record<string, unknown> = {}) => ({
      id, mode: 'payment', status: 'complete', payment_status: 'paid', livemode: false, amount_total: cents,
      metadata: { kind: 'license', business_id: team, product: 'team', seats }, payment_intent: { id: `pi_${id}`, latest_charge: { refunded: false } }, ...more,
    })
    const send = (id: string, type: string, object: unknown) => processStripeEvent({ id, type, livemode: false, created: 1_900_000_000, data: { object } } as never)
    const buy = (event: string, s: ReturnType<typeof session>) => {
      outside.checkoutSession.mockResolvedValue(s)
      return send(event, 'checkout.session.completed', s)
    }
    const invite = async (email: string) => {
      const sent = await sendInvitation({ businessId: team, businessName: 'Tess & Co', inviter: { id: tess, name: 'Tess', email: 'tess@example.com' }, email, role: 'coach', coaches: true, title: null })
      if ('error' in sent) throw new Error(sent.error)
      return sent.url.split('/join/')[1]
    }
    const join = (token: string, who: { id: string; email: string }, db = adminDb()) => acceptInvitation({ token }, { ...who, emailConfirmed: true }, db)

    beforeAll(async () => {
      tess = await createUser(sql, 'tess@example.com', 'Tess Orr')
      team = await as(sql, tess, async (tx) => (await tx<{ id: string }[]>`SELECT public.create_business('Tess & Co', 'tess-co') AS id`)[0].id)
      for (const name of ['ada', 'ben', 'cy', 'di']) joiners.push({ email: `${name}@seats.test`, id: await createUser(sql, `${name}@seats.test`, name) })
    })
    afterAll(async () => {
      await sql`DELETE FROM public.businesses WHERE id = ${team}`
    })

    it('adds up what a team bought, and what it was given', async () => {
      expect(await plan()).toMatchObject({ plan: 'free', seats: 1, bought: [] })
      expect(await checkCanInvite(team, 'ada@seats.test')).toContain('Get Team')
      await buy('evt_team_1', session('cs_team_1', '2', 7300))
      await buy('evt_team_1b', session('cs_team_1', '2', 7300))
      expect(await plan()).toMatchObject({ plan: 'team', seats: 2, bought: [{ amountCents: 7300, seats: 2 }], limits: { people: 2, bookingPages: null, feePercent: 0, zoom: true, teamDashboard: false } })
      await buy('evt_team_2', session('cs_team_2', '1', 2400))
      expect(await plan()).toMatchObject({ seats: 3, bought: [{ seats: 1 }, { seats: 2 }] })
      // The way plans were given away before licenses had seats. An old subscription counts for nothing.
      await sql`INSERT INTO public.workspace_subscriptions (business_id, livemode, source, plan, status, seats) VALUES (${team}, true, 'complimentary', 'team', 'active', 5)`
      await sql`INSERT INTO public.workspace_subscriptions (business_id, livemode, plan, billing_interval, status, seats, stripe_subscription_id) VALUES (${team}, false, 'team', 'year', 'active', 9, 'sub_old')`
      expect(await plan()).toMatchObject({ seats: 8 })
      await sql`DELETE FROM public.workspace_subscriptions WHERE business_id = ${team}`
      // Pro is for personal accounts only.
      await sql`INSERT INTO public.licenses (business_id, source, livemode) VALUES (${team}, 'complimentary', false)`
      expect(await plan()).toMatchObject({ seats: 3 })
      await sql`DELETE FROM public.licenses WHERE business_id = ${team} AND product = 'pro'`
    })

    it('never records a purchase without knowing how many seats it was for', async () => {
      for (const seats of [undefined, '0', 'three', '9999']) await expect(buy(`evt_team_bad_${seats}`, session('cs_team_bad', seats, 2400))).rejects.toThrow(/how many seats/)
      await expect(sql`INSERT INTO public.licenses (business_id, product, seats, source, livemode) VALUES (${team}, 'pro', 2, 'complimentary', false)`).rejects.toThrow(/licenses_seats/)
      expect(await plan()).toMatchObject({ seats: 3 })
    })

    it('holds a seat for each open invitation, and lets nobody join without one', async () => {
      const [ada, ben, cy, di] = joiners
      const first = await invite(ada.email)
      expect(await checkCanInvite(team, ben.email)).toBeNull()
      const second = await invite(ben.email)
      // Three seats: the owner and two invitations. Sending one of those again is fine.
      expect(await checkCanInvite(team, cy.email)).toContain('counting the 2 invitations')
      expect(await checkCanInvite(team, ' BEN@seats.test')).toBeNull()
      await sql`UPDATE public.invitations SET expires_at = now() - interval '1 minute' WHERE email = ${ben.email}`
      expect(await checkCanInvite(team, cy.email)).toBeNull()
      const third = await invite(cy.email)
      await sql`UPDATE public.invitations SET expires_at = now() + interval '1 day' WHERE email = ${ben.email}`

      // Three invitations are open for two seats. Two people at once can't both take the last one.
      expect((await join(first, ada)).ok).toBe(true)
      const servers = [1, 2].map(() => postgres(DB_URL!, { max: 1, onnotice: () => {} }))
      const [one, two] = servers.map((client) => drizzle(client, { schema }))
      const results = await Promise.all([join(second, ben, one), join(third, cy, two)])
      await Promise.all(servers.map((client) => client.end()))
      expect(results.filter((r) => r.ok)).toHaveLength(1)
      expect(results.find((r) => !r.ok)).toEqual({ ok: false, reason: 'full' })
      expect(await people()).toBe(3)
      expect(await checkCanInvite(team, di.email)).toContain('All 3 of your team’s seats are taken')

      // When someone leaves, their seat goes to whoever is next, with the same link.
      const [late, link] = results[0].ok ? [cy, third] : [ben, second]
      await sql`UPDATE public.memberships SET status = 'inactive' WHERE business_id = ${team} AND user_id = ${ada.id}`
      expect((await join(link, late)).ok).toBe(true)
      expect(await people()).toBe(3)
    })

    it('takes back the seats a refunded payment bought, and removes nobody', async () => {
      await send('evt_team_ref', 'charge.refunded', { payment_intent: 'pi_cs_team_1', refunded: true })
      expect(await plan()).toMatchObject({ plan: 'team', seats: 1, bought: [{ seats: 1 }] })
      expect(await people()).toBe(3)
      const di = joiners[3]
      expect(await checkCanInvite(team, di.email)).toContain('Your team’s only seat is taken')
      expect(await join(await invite(di.email), di)).toEqual({ ok: false, reason: 'full' })
      await send('evt_team_ref2', 'charge.refunded', { payment_intent: 'pi_cs_team_2', refunded: true })
      expect(await plan()).toMatchObject({ plan: 'free', seats: 1, bought: [] })
      expect(await people()).toBe(3)
    })
  })

  describe('upgrading a personal account to a team (D-133)', () => {
    let uma: string
    let account: string
    const session = (id: string, metadata: Record<string, string>, cents: number, more: Record<string, unknown> = {}) => ({
      id, mode: 'payment', status: 'complete', payment_status: 'paid', livemode: false, amount_total: cents,
      metadata: { kind: 'license', business_id: account, ...metadata }, payment_intent: { id: `pi_${id}`, latest_charge: { refunded: false } }, ...more,
    })
    const send = (id: string, type: string, object: unknown, connected?: string) => processStripeEvent({ id, type, account: connected, livemode: false, created: 1_900_000_000, data: { object } } as never)
    const buy = (event: string, s: ReturnType<typeof session>, connected?: string) => {
      outside.checkoutSession.mockResolvedValue(s)
      return send(event, 'checkout.session.completed', s, connected)
    }
    const upgrade = (seats: number) => ({ product: 'team', seats: String(seats), team_name: 'Uma & Friends' })
    const now = async () => (await sql`SELECT kind, name, slug FROM public.businesses WHERE id = ${account}`)[0]
    const personal = { kind: 'personal', name: 'Uma Vale', slug: 'uma-vale' }
    const page = () => sql`SELECT id, slug, active, host_membership_id FROM public.booking_pages WHERE business_id = ${account}`

    beforeEach(async () => {
      uma = await createUser(sql, 'uma@example.com', 'Uma Vale')
      account = await as(sql, uma, async (tx) => (await tx<{ id: string }[]>`SELECT public.create_personal_account('Uma Vale', 'uma-vale', 'UTC') AS id`)[0].id)
    })
    afterEach(async () => {
      await sql`DELETE FROM public.businesses WHERE created_by = ${uma}`
      await sql`DELETE FROM auth.users WHERE id = ${uma}`
      await sql`DELETE FROM public.stripe_events WHERE id LIKE 'evt_up_%'`
    })

    it('counts Pro as the first person, and keeps the link and event types', async () => {
      await buy('evt_up_pro', session('cs_up_pro', {}, 4900))
      const before = await page()
      expect(before).toHaveLength(1)
      await buy('evt_up_1', session('cs_up_1', upgrade(2), 4800))
      expect(await now()).toEqual({ kind: 'business', name: 'Uma & Friends', slug: 'uma-vale' })
      expect(await readPlan(account)).toMatchObject({ plan: 'team', personal: false, seats: 3, limits: { people: 3, bookingPages: null, feePercent: 0 } })
      expect((await readPlan(account)).bought.map((b) => [b.amountCents, b.seats])).toEqual([[4800, 2], [4900, 1]])
      expect(await page()).toEqual(before)
      expect(await checkCanInvite(account, 'vic@example.com')).toBeNull()
    })

    it('happens once, so being told again never undoes a new name', async () => {
      const paid = session('cs_up_2', upgrade(2), 7300)
      await buy('evt_up_2', paid)
      await sql`UPDATE public.businesses SET name = 'Vale Studio' WHERE id = ${account}`
      await buy('evt_up_2b', paid)
      // Nor does the team take its owner's new name, as a personal account does.
      await sql`UPDATE public.profiles SET full_name = 'Uma Stone' WHERE id = ${uma}`
      expect(await now()).toMatchObject({ kind: 'business', name: 'Vale Studio' })
      expect(await readPlan(account)).toMatchObject({ plan: 'team', seats: 2, bought: [{ amountCents: 7300, seats: 2 }] })
      // They can have a personal page of their own again.
      expect(await as(sql, uma, (tx) => tx`SELECT public.create_personal_account('Uma Stone', 'uma-stone', 'UTC') AS id`)).toHaveLength(1)
    })

    it('needs a real payment that hasn’t been refunded', async () => {
      await buy('evt_up_unpaid', session('cs_up_unpaid', upgrade(1), 2400, { payment_status: 'unpaid' }))
      await buy('evt_up_open', session('cs_up_open', upgrade(1), 2400, { status: 'open' }))
      await buy('evt_up_forged', session('cs_up_forged', upgrade(1), 2400), 'acct_someone')
      await buy('evt_up_refunded', session('cs_up_refunded', upgrade(2), 7300, { payment_intent: { id: 'pi_cs_up_refunded', latest_charge: { refunded: true } } }))
      expect(await now()).toEqual(personal)
      expect(await readPlan(account)).toMatchObject({ plan: 'free', personal: true })
      // Buying Pro never changes the account.
      await buy('evt_up_pro3', session('cs_up_pro3', {}, 4900))
      expect(await now()).toEqual(personal)
    })

    it('changes nothing if the account can’t be changed, so Stripe tells us again', async () => {
      await expect(buy('evt_up_bad', session('cs_up_bad', { ...upgrade(2), team_name: 'x'.repeat(81) }, 7300))).rejects.toThrow()
      expect(await now()).toEqual(personal)
      expect(await sql`SELECT 1 FROM public.licenses WHERE business_id = ${account}`).toHaveLength(0)
    })

    it('stays a team when a payment is refunded, with the seats that are left', async () => {
      await buy('evt_up_pro4', session('cs_up_pro4', {}, 4900))
      await buy('evt_up_4', session('cs_up_4', upgrade(1), 2400))
      await send('evt_up_ref1', 'charge.refunded', { payment_intent: 'pi_cs_up_4', refunded: true })
      expect(await readPlan(account)).toMatchObject({ plan: 'team', seats: 1, bought: [{ amountCents: 4900, seats: 1 }] })
      await send('evt_up_ref2', 'charge.refunded', { payment_intent: 'pi_cs_up_pro4', refunded: true })
      expect(await readPlan(account)).toMatchObject({ plan: 'free', personal: false, bought: [] })
      expect(await now()).toMatchObject({ kind: 'business', name: 'Uma & Friends' })
    })

    it('keeps a plan that was given away as the first seat', async () => {
      await sql`INSERT INTO public.licenses (business_id, source, livemode) VALUES (${account}, 'complimentary', false)`
      await buy('evt_up_5', session('cs_up_5', upgrade(1), 2400))
      expect(await readPlan(account)).toMatchObject({ plan: 'team', seats: 2, bought: [{ seats: 1 }] })
    })
  })

  describe('deleting an account (D-084)', () => {
    let ivy: string
    let ivyPage: string
    let studio: string
    let owner: Record<string, string>
    const user = () => ({ id: ivy, email: 'ivy@example.com', name: 'Ivy Lang' })
    // Supabase Storage, with one file in every folder.
    const removed: string[] = []
    let storageDown = false
    const storage = { from: (bucket: string) => ({
      list: async () => (storageDown ? { data: null, error: new Error('down') } : { data: [{ name: 'a.png' }], error: null }),
      remove: async (paths: string[]) => { removed.push(...paths.map((path) => `${bucket}/${path}`)); return { data: [], error: null } },
    }) } as unknown as Parameters<typeof deleteAccount>[1]
    const book = async (business: string, host: string, hostUser: string, hour: string, more: Record<string, unknown> = {}) =>
      (await sql`INSERT INTO public.bookings ${sql({ business_id: business, host_membership_id: host, host_user_id: hostUser, title: 'Chat', starts_at: `2034-05-02T${hour}:00:00Z`, ends_at: `2034-05-02T${hour}:30:00Z`, guest_name: 'Guest', guest_email: 'guest@example.com', guest_timezone: 'UTC', location_type: 'phone', ...more })} RETURNING id`)[0].id as string

    beforeAll(async () => {
      ivy = await createUser(sql, 'ivy@example.com', 'Ivy Lang')
      const own = async (tx: postgres.TransactionSql) => [
        (await tx<{ id: string }[]>`SELECT public.create_personal_account('Ivy Lang', 'ivy-lang', 'UTC') AS id`)[0].id,
        (await tx<{ id: string }[]>`SELECT public.create_business('Ivy Studio', 'ivy-studio') AS id`)[0].id,
      ]
      ;[ivyPage, studio] = await as(sql, ivy, own)
      owner = Object.fromEntries((await sql`SELECT business_id, id FROM public.memberships WHERE user_id = ${ivy}`).map((r) => [r.business_id, r.id]))
      vi.spyOn(console, 'error').mockImplementation(() => undefined)
    })
    afterAll(() => { vi.mocked(console.error).mockRestore() })

    it('waits while a team, clients or paid guests depend on it', async () => {
      const blockers = async () => (await checkDeletion(ivy)).blockers
      expect(await checkDeletion(ivy)).toMatchObject({ owned: [{ name: 'Ivy Lang', kind: 'personal' }, { name: 'Ivy Studio', kind: 'business' }], upcoming: 0, blockers: [] })

      const [member] = await sql`INSERT INTO public.memberships (business_id, user_id, role) VALUES (${studio}, ${outsider}, 'coach') RETURNING id`
      expect(await blockers()).toEqual([expect.stringContaining('Ivy Studio still has 1 other person')])
      await sql`DELETE FROM public.memberships WHERE id = ${member.id}`

      const [client] = await sql`INSERT INTO public.coaching_clients (business_id, name) VALUES (${studio}, 'Sam') RETURNING id`
      expect(await blockers()).toEqual([expect.stringContaining('client records')])
      await sql`DELETE FROM public.coaching_clients WHERE id = ${client.id}`

      const paid = await book(studio, owner[studio], ivy, '09', { payment_status: 'paid', price_cents: 5000 })
      expect(await blockers()).toEqual([expect.stringContaining('refund')])
      const held = { status: 'pending_payment', payment_status: 'pending', price_cents: 5000 }
      await sql`UPDATE public.bookings SET ${sql({ ...held, hold_expires_at: new Date(Date.now() + 60_000) })} WHERE id = ${paid}`
      expect(await blockers()).toEqual([expect.stringContaining('paying')])
      await sql`UPDATE public.bookings SET hold_expires_at = now() - interval '1 minute' WHERE id = ${paid}`
      expect(await blockers()).toEqual([])
      await sql`DELETE FROM public.bookings WHERE id = ${paid}`

      // A team they don't own can cancel, or give the booking to someone else.
      const [left] = await sql`INSERT INTO public.memberships (business_id, user_id, role) VALUES (${willow}, ${ivy}, 'coach') RETURNING id`
      const elsewhere = await book(willow, left.id, ivy, '10', { payment_status: 'paid', price_cents: 5000 })
      expect(await blockers()).toEqual([expect.stringContaining('hosting for Willow Coaching')])
      expect(await deleteAccount(user(), storage)).toContain('hosting for Willow Coaching')
      expect(await sql`SELECT status FROM public.memberships WHERE id = ${left.id}`).toEqual([{ status: 'active' }])
      await sql`DELETE FROM public.bookings WHERE id = ${elsewhere}`
      expect(await checkDeletion(ivy)).toMatchObject({ elsewhere: [{ name: 'Willow Coaching', active: true }], upcoming: 0, blockers: [] })
      await sql`DELETE FROM public.memberships WHERE id = ${left.id}`
      expect(removed).toEqual([])
    })

    it('cancels bookings, ends billing, removes files and connections, and leaves everyone else alone', async () => {
      const kept = await book(willow, (await sql`SELECT id FROM public.memberships WHERE business_id = ${willow} AND user_id = ${eleni}`)[0].id, eleni, '11')
      await book(ivyPage, owner[ivyPage], ivy, '12')
      await book(studio, owner[studio], ivy, '13', { guest_email: 'second@example.com' })
      await sql`INSERT INTO public.inquiries (business_id, source, contact_name, contact_email, student_name, owner_membership_id) VALUES (${studio}, 'staff', 'Dana', 'dana@example.com', 'Maya', ${owner[studio]})`
      await sql`INSERT INTO public.licenses (business_id, source, livemode) VALUES (${ivyPage}, 'complimentary', false)`
      await sql`INSERT INTO public.workspace_billing_customers (business_id, livemode, stripe_customer_id) VALUES (${studio}, false, 'cus_ivy')`
      await sql`INSERT INTO public.google_calendar_connections (user_id, google_email, google_sub, scopes) VALUES (${ivy}, 'ivy@example.com', 'g-ivy', '{}')`
      await sql`INSERT INTO public.google_calendar_tokens (user_id, refresh_token_ciphertext) VALUES (${ivy}, ${encryptSecret('refresh-ivy', process.env.GOOGLE_TOKEN_ENCRYPTION_KEY!)})`
      outside.checkoutSessions.mockResolvedValue({ data: [{ id: 'cs_ivy_open' }] })
      outside.subscriptions.mockResolvedValue({ data: [{ id: 'sub_ivy', status: 'past_due' }, { id: 'sub_ivy_old', status: 'incomplete_expired' }] })
      const google = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response())
      outside.sendEmail.mockClear()

      // Stripe can't be reached: nothing has happened yet.
      outside.cancelSubscription.mockRejectedValueOnce(new Error('Stripe is down'))
      expect(await deleteAccount(user(), storage)).toContain('still here')
      expect((await checkDeletion(ivy)).upcoming).toBe(2)
      expect(outside.sendEmail).not.toHaveBeenCalled()
      // Files can't be removed: the guests know by now, but the account is there to try again.
      storageDown = true
      expect(await deleteAccount(user(), storage)).toContain('still here')
      storageDown = false
      expect((await checkDeletion(ivy))).toMatchObject({ upcoming: 0, owned: [{ id: ivyPage }, { id: studio }] })

      expect(await deleteAccount(user(), storage)).toBeNull()
      expect(outside.expireSession).toHaveBeenLastCalledWith('cs_ivy_open')
      expect(outside.cancelSubscription.mock.calls.every(([id]) => id === 'sub_ivy')).toBe(true)
      expect(removed).toEqual([`profile-photos/${ivy}/a.png`, `business-logos/${ivyPage}/a.png`, `business-logos/${studio}/a.png`])
      expect(String(google.mock.calls[0][1]?.body)).toContain('refresh-ivy')
      google.mockRestore()
      // Each guest hears once, then the person themself.
      expect(outside.sendEmail.mock.calls.map(([to]) => to)).toEqual(['guest@example.com', 'second@example.com', 'ivy@example.com'])

      for (const gone of [sql`SELECT 1 FROM auth.users WHERE id = ${ivy}`, sql`SELECT 1 FROM public.profiles WHERE id = ${ivy}`, sql`SELECT 1 FROM public.businesses WHERE id IN (${ivyPage}, ${studio})`,
        sql`SELECT 1 FROM public.bookings WHERE host_user_id = ${ivy}`, sql`SELECT 1 FROM public.inquiries WHERE business_id = ${studio}`, sql`SELECT 1 FROM public.google_calendar_tokens WHERE user_id = ${ivy}`]) expect(await gone).toHaveLength(0)
      expect(await sql`SELECT status FROM public.bookings WHERE id = ${kept}`).toEqual([{ status: 'confirmed' }])
      await sql`DELETE FROM public.bookings WHERE id = ${kept}`
    })

    it('leaves a team its past bookings, without who hosted them (D-135)', async () => {
      const jo = await createUser(sql, 'jo-leaver@example.com', 'Jo Leaver')
      const [seat] = await sql`INSERT INTO public.memberships (business_id, user_id, role, title, specialties) VALUES (${willow}, ${jo}, 'coach', 'Piano', '{piano}') RETURNING id`
      const [page] = await sql`INSERT INTO public.booking_pages (business_id, host_membership_id, title, slug, duration_minutes, location_type) VALUES (${willow}, ${seat.id}, 'Jo call', 'jo-call', 30, 'phone') RETURNING id`
      await sql`INSERT INTO public.invitations (business_id, email, role, token_hash, expires_at, accepted_at, accepted_by) VALUES (${willow}, 'jo-leaver@example.com', 'coach', 'jo-hash', now(), now(), ${jo})`
      const past = { starts_at: '2024-05-02T09:00:00Z', ends_at: '2024-05-02T09:30:00Z' }
      const done = await book(willow, seat.id, jo, '09', { ...past, booking_page_id: page.id })
      // A group event and someone's place in it, which has to have the same host.
      const session = await book(willow, seat.id, jo, '10', { starts_at: '2024-05-03T09:00:00Z', ends_at: '2024-05-03T09:30:00Z', places: 5, guest_email: null })
      const place = await book(willow, seat.id, jo, '10', { starts_at: '2024-05-03T09:00:00Z', ends_at: '2024-05-03T09:30:00Z', session_id: session, guest_email: 'place@example.com' })
      const next = await book(willow, seat.id, jo, '14', { guest_email: 'next@example.com' })
      outside.sendEmail.mockClear()
      outside.checkoutSessions.mockResolvedValue({ data: [] })

      expect(await checkDeletion(jo)).toMatchObject({ owned: [], elsewhere: [{ name: 'Willow Coaching', active: true }], upcoming: 1, blockers: [] })
      expect(await deleteAccount({ id: jo, email: 'jo-leaver@example.com', name: 'Jo Leaver' }, storage)).toBeNull()
      expect(outside.sendEmail.mock.calls.map(([to]) => to)).toEqual(['next@example.com', 'jo-leaver@example.com'])

      const [member] = await sql`SELECT m.user_id, m.status, m.title, m.specialties, p.full_name, p.email, u.email AS login FROM public.memberships m
        JOIN public.profiles p ON p.id = m.user_id JOIN auth.users u ON u.id = m.user_id WHERE m.id = ${seat.id}`
      expect(member).toMatchObject({ status: 'inactive', title: null, specialties: [], full_name: null, email: null, login: null })
      expect(member.user_id).not.toBe(jo)
      const rows = await sql`SELECT id, status, host_user_id FROM public.bookings WHERE host_membership_id = ${seat.id}`
      expect(Object.fromEntries(rows.map((r) => [r.id, r.status]))).toEqual({ [done]: 'confirmed', [session]: 'confirmed', [place]: 'confirmed', [next]: 'cancelled' })
      expect(rows.every((r) => r.host_user_id === member.user_id)).toBe(true)
      expect(await sql`SELECT active FROM public.booking_pages WHERE id = ${page.id}`).toEqual([{ active: false }])
      for (const gone of [sql`SELECT 1 FROM auth.users WHERE id = ${jo}`, sql`SELECT 1 FROM public.profiles WHERE email = 'jo-leaver@example.com'`, sql`SELECT 1 FROM public.invitations WHERE email = 'jo-leaver@example.com'`]) expect(await gone).toHaveLength(0)
      // The owner still sees the bookings, and the address is free to sign up with again.
      expect(await as(sql, eleni, (tx) => tx`SELECT id FROM public.bookings WHERE host_membership_id = ${seat.id}`)).toHaveLength(4)
      const again = await createUser(sql, 'jo-leaver@example.com', 'Jo Again')
      expect(await checkDeletion(again)).toEqual({ owned: [], elsewhere: [], upcoming: 0, blockers: [] })
      await sql`DELETE FROM public.memberships WHERE id = ${seat.id}`
      await sql`DELETE FROM auth.users WHERE id IN (${again}, ${member.user_id})`
    })

    it('deletes someone who never set up a business, or left the only team they were on (D-135)', async () => {
      const kim = await createUser(sql, 'kim-new@example.com', 'Kim New')
      const [seat] = await sql`INSERT INTO public.memberships (business_id, user_id, role, status) VALUES (${willow}, ${kim}, 'coach', 'inactive') RETURNING id`
      const before = await sql`SELECT count(*)::int AS n FROM auth.users`
      expect(await deleteAccount({ id: kim, email: 'kim-new@example.com', name: 'Kim New' }, storage)).toBeNull()
      // They hosted nothing, so there's nothing to keep.
      expect(await sql`SELECT count(*)::int AS n FROM auth.users`).toEqual([{ n: before[0].n - 1 }])
      expect(await sql`SELECT 1 FROM public.memberships WHERE id = ${seat.id}`).toHaveLength(0)
    })
  })

  describe('personal accounts (D-077)', () => {
    let paula: string
    let account: string

    beforeAll(async () => {
      paula = await createUser(sql, 'paula@example.com', 'Paula')
      account = await as(sql, paula, async (tx) => {
        const [r] = await tx<{ id: string }[]>`SELECT public.create_personal_account('  Paula Rey ', 'paula-rey', 'Europe/Madrid') AS id`
        return r.id
      })
    })
    // Later tests count what each person can see.
    afterAll(async () => {
      await sql`DELETE FROM public.businesses WHERE created_by = ${paula}`
    })

    it('makes a link that can be booked straight away, without coaching', async () => {
      const [b] = await sql`SELECT name, slug, timezone, kind, coaching_enabled FROM public.businesses WHERE id = ${account}`
      expect(b).toEqual({ name: 'Paula Rey', slug: 'paula-rey', timezone: 'Europe/Madrid', kind: 'personal', coaching_enabled: false })
      const pages = await sql`SELECT p.slug, p.duration_minutes, p.active, m.user_id, m.role, m.coaches FROM public.booking_pages p
        JOIN public.memberships m ON m.id = p.host_membership_id WHERE p.business_id = ${account}`
      expect(pages).toEqual([{ slug: '30min', duration_minutes: 30, active: true, user_id: paula, role: 'owner', coaches: true }])
      expect(await sql`SELECT full_name FROM public.profiles WHERE id = ${paula}`).toEqual([{ full_name: 'Paula Rey' }])
    })

    it('gives the ready-made meeting Google Meet links once Google Calendar is connected (D-078)', async () => {
      financeSql ??= postgres(DB_URL!, { max: 1, prepare: false, onnotice: () => {} })
      const db = drizzle(financeSql, { schema })
      const meeting = async () => (await sql`SELECT location_type, location_detail FROM public.booking_pages WHERE business_id = ${account}`)[0]
      expect(await meeting()).toEqual({ location_type: 'video_link', location_detail: READY_MADE_NOTE })

      // Their own words, and other people's meetings, are left alone.
      await sql`UPDATE public.booking_pages SET location_detail = 'I’ll call you' WHERE business_id = ${account}`
      expect(await switchReadyMadeToMeet(paula, db)).toBe(false)
      await sql`UPDATE public.booking_pages SET location_detail = ${READY_MADE_NOTE} WHERE business_id = ${account}`
      expect(await switchReadyMadeToMeet(eleni, db)).toBe(false)
      expect(await meeting()).toEqual({ location_type: 'video_link', location_detail: READY_MADE_NOTE })

      expect(await switchReadyMadeToMeet(paula, db)).toBe(true)
      expect(await meeting()).toEqual({ location_type: 'google_meet', location_detail: null })
      expect(await switchReadyMadeToMeet(paula, db)).toBe(false)
    })

    it('gives each Google Meet booking its own link, or says who will send one (D-078)', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined)
      const [page] = await sql`SELECT id, host_membership_id AS host FROM public.booking_pages WHERE business_id = ${account}`
      const book = async (day: number) => (await sql`INSERT INTO public.bookings (business_id, booking_page_id, host_membership_id, host_user_id, title, starts_at, ends_at, guest_name, guest_email, location_type)
        VALUES (${account}, ${page.id}, ${page.host}, ${paula}, '30-minute meeting', ${`2031-03-0${day}T17:00:00Z`}, ${`2031-03-0${day}T17:30:00Z`}, 'Jo', 'jo@example.com', 'google_meet') RETURNING id`)[0].id as string
      const saved = async (id: string) => (await sql`SELECT location_detail, meeting_error, google_event_id FROM public.bookings WHERE id = ${id}`)[0]
      const emailTo = (to: string) => (outside.sendEmail.mock.calls.findLast((call) => call[0] === to)![1] as EmailMessage).text
      const link = 'https://meet.google.com/abc-defg-hij'

      // Google isn't connected: the booking stands, and both people know what happens next.
      expect(await withoutGoogleCalendar([page.host])).toEqual(['Paula Rey'])
      const first = await book(1)
      await afterConfirmed(first)
      expect(await saved(first)).toEqual({ location_detail: null, meeting_error: NO_MEET_LINK.notConnected, google_event_id: null })
      expect(outside.createBookingEvent).not.toHaveBeenCalled()
      expect(emailTo('jo@example.com')).toContain('Paula Rey will send you the meeting link.')
      expect(emailTo('paula@example.com')).toContain(NO_MEET_LINK.notConnected)

      await sql`INSERT INTO public.google_calendar_connections (user_id, google_email, google_sub, scopes, busy_calendar_ids, destination_calendar_id)
        VALUES (${paula}, 'paula@example.com', 'g-paula', '{}', '{primary}', 'primary')`
      outside.createBookingEvent.mockResolvedValueOnce({ id: 'event-2', meetUrl: link })
      expect(await withoutGoogleCalendar([page.host])).toEqual([])
      const second = await book(2)
      await afterConfirmed(second)
      expect(outside.createBookingEvent.mock.lastCall![2]).toMatchObject({ meet: true, bookingId: second })
      expect(await saved(second)).toEqual({ location_detail: link, meeting_error: null, google_event_id: 'event-2' })
      expect(emailTo('jo@example.com')).toContain(link)
      expect(emailTo('paula@example.com')).toContain(link)

      // Google is down: same as having no link.
      outside.createBookingEvent.mockRejectedValueOnce(new Error('Google is down'))
      const third = await book(3)
      await afterConfirmed(third)
      expect(await saved(third)).toEqual({ location_detail: null, meeting_error: NO_MEET_LINK.waiting, google_event_id: null })

      // Moving a booking keeps its link; one without a link gets another chance, and one invitation.
      const move = async (id: string) => afterBookingMoved((await adminDb().query.bookings.findFirst({ where: (b, { eq }) => eq(b.id, id) }))!)
      outside.createBookingEvent.mockClear()
      await move(second)
      expect(outside.createBookingEvent).not.toHaveBeenCalled()
      expect(outside.updateBookingEvent).toHaveBeenCalledTimes(1)
      expect((await saved(second)).location_detail).toBe(link)
      outside.createBookingEvent.mockResolvedValueOnce({ id: 'event-1', meetUrl: link })
      await move(first)
      expect(await saved(first)).toEqual({ location_detail: link, meeting_error: null, google_event_id: 'event-1' })
      expect(outside.updateBookingEvent).toHaveBeenCalledTimes(1)

      vi.mocked(console.error).mockRestore()
      await sql`DELETE FROM public.bookings WHERE business_id = ${account}`
    })

    it('allows one per person, and leaves nothing behind when it fails', async () => {
      await expect(as(sql, paula, (tx) => tx`SELECT public.create_personal_account('Paula Rey', 'paula-two', 'UTC')`)).rejects.toThrow(/businesses_one_personal_key/)
      const other = await createUser(sql, 'personal-two@example.com', 'Pat Two')
      await expect(as(sql, other, (tx) => tx`SELECT public.create_personal_account('Pat Two', 'paula-rey', 'UTC')`)).rejects.toThrow(/businesses_slug_key/)
      await expect(as(sql, other, (tx) => tx`SELECT public.create_personal_account('Pat Two', 'pat-two', 'Mars/Olympus')`)).rejects.toThrow(/Unknown time zone/)
      await expect(as(sql, null, (tx) => tx`SELECT public.create_personal_account('Nobody', 'nobody-here', 'UTC')`)).rejects.toThrow(/permission denied/)
      expect(await sql`SELECT id FROM public.memberships WHERE user_id = ${other}`).toHaveLength(0)
    })

    it('can run a business as well', async () => {
      const id = await as(sql, paula, async (tx) => (await tx<{ id: string }[]>`SELECT public.create_business('Rey Studio', 'rey-studio') AS id`)[0].id)
      expect(await sql`SELECT kind, coaching_enabled FROM public.businesses WHERE id = ${id}`).toEqual([{ kind: 'business', coaching_enabled: false }])
    })

    it('gives a new business the coaching suite only when its owner already runs a business with it', async () => {
      const cora = await createUser(sql, 'cora@example.com', 'Cora')
      const make = (slug: string) => as(sql, cora, async (tx) => (await tx<{ id: string }[]>`SELECT public.create_business('Cora Coaching', ${slug}) AS id`)[0].id)
      const first = await make('cora-one')
      await sql`UPDATE public.businesses SET coaching_enabled = true WHERE id = ${first}`
      const second = await make('cora-two')
      expect(await sql`SELECT coaching_enabled FROM public.businesses WHERE id = ${second}`).toEqual([{ coaching_enabled: true }])
      const personal = await as(sql, cora, async (tx) => (await tx<{ id: string }[]>`SELECT public.create_personal_account('Cora', 'cora-herself', 'UTC') AS id`)[0].id)
      expect(await sql`SELECT coaching_enabled FROM public.businesses WHERE id = ${personal}`).toEqual([{ coaching_enabled: false }])
      await sql`DELETE FROM public.businesses WHERE created_by = ${cora}`
    })

    it('follows the person’s profile name, and only theirs', async () => {
      await as(sql, paula, (tx) => tx`UPDATE public.profiles SET full_name = 'Paula Rey-Soto' WHERE id = ${paula}`)
      const names = await sql`SELECT name FROM public.businesses WHERE created_by = ${paula} ORDER BY kind`
      expect(names.map((n) => n.name)).toEqual(['Rey Studio', 'Paula Rey-Soto'])
    })

    it('keeps the account kind, the coaching switch and the creator out of owners’ hands', async () => {
      for (const change of [`coaching_enabled = true`, `kind = 'business'`, `created_by = null`]) {
        await expect(as(sql, paula, (tx) => tx.unsafe(`UPDATE public.businesses SET ${change} WHERE id = '${account}'`)), change).rejects.toThrow(/permission denied/)
      }
      expect(await as(sql, paula, (tx) => tx`UPDATE public.businesses SET slug = 'paula', timezone = 'UTC' WHERE id = ${account} RETURNING slug`)).toEqual([{ slug: 'paula' }])
    })

    it('refuses links the site uses, and knows the same ones as the app', async () => {
      await expect(as(sql, paula, (tx) => tx`UPDATE public.businesses SET slug = 'pricing' WHERE id = ${account}`)).rejects.toThrow(/reserved/)
      await expect(as(sql, paula, (tx) => tx`SELECT public.create_business('Support', 'support')`)).rejects.toThrow(/reserved/)
      const rows = await sql<{ slug: string }[]>`SELECT slug FROM private.reserved_slugs`
      expect(rows.map((r) => r.slug).sort()).toEqual([...RESERVED_SLUGS].sort())
      await expect(as(sql, paula, (tx) => tx`SELECT slug FROM private.reserved_slugs`)).rejects.toThrow(/permission denied/)
    })

    it('shows visitors the photo in use on a personal account, and no other photo', async () => {
      const [current, old] = [`${paula}/current.png`, `${paula}/old.png`]
      await as(sql, paula, (tx) => tx`INSERT INTO storage.objects (bucket_id, name) VALUES ('profile-photos', ${current}), ('profile-photos', ${old})`)
      await as(sql, paula, (tx) => tx`UPDATE public.profiles SET avatar_path = ${current} WHERE id = ${paula}`)
      await as(sql, eleni, (tx) => tx`INSERT INTO storage.objects (bucket_id, name) VALUES ('profile-photos', ${`${eleni}/mine.png`})`)
      await as(sql, eleni, (tx) => tx`UPDATE public.profiles SET avatar_path = ${`${eleni}/mine.png`} WHERE id = ${eleni}`)
      expect(await as(sql, null, (tx) => tx`SELECT name FROM storage.objects`)).toEqual([{ name: current }])
      expect(await as(sql, outsider, (tx) => tx`SELECT name FROM storage.objects`)).toEqual([{ name: current }])
      expect(await as(sql, outsider, (tx) => tx`DELETE FROM storage.objects RETURNING name`)).toEqual([])
      await sql`UPDATE public.profiles SET avatar_path = null`
      await sql`DELETE FROM storage.objects`
    })
  })

  it('hides everything from anonymous visitors', async () => {
    expect(await as(sql, null, (tx) => tx`SELECT id FROM public.businesses`)).toHaveLength(0)
    expect(await as(sql, null, (tx) => tx`SELECT id FROM public.memberships`)).toHaveLength(0)
    expect(await as(sql, null, (tx) => tx`SELECT id FROM public.profiles`)).toHaveLength(0)
    await expect(as(sql, null, (tx) => tx`SELECT public.create_business('Sneaky', 'sneaky')`)).rejects.toThrow(/permission denied/)
  })

  it('keeps one business invisible to members of another', async () => {
    await as(sql, outsider, (tx) => tx`SELECT public.create_business('Other Coaching', 'other-coaching')`)
    const seen = await as(sql, outsider, (tx) => tx<{ name: string }[]>`SELECT name FROM public.businesses`)
    expect(seen.map((b) => b.name)).toEqual(['Other Coaching'])
    expect(await as(sql, outsider, (tx) => tx`SELECT id FROM public.memberships WHERE business_id = ${willow}`)).toHaveLength(0)
    expect(await as(sql, outsider, (tx) => tx`SELECT id FROM public.profiles WHERE id = ${eleni}`)).toHaveLength(0)
  })

  it('stops outsiders from joining or editing a business', async () => {
    await expect(as(sql, outsider, (tx) => tx`INSERT INTO public.memberships (business_id, user_id, role) VALUES (${willow}, ${outsider}, 'coach')`)).rejects.toThrow(/permission denied/)
    const updated = await as(sql, outsider, (tx) => tx`UPDATE public.businesses SET name = 'Hijacked' WHERE id = ${willow} RETURNING id`)
    expect(updated).toHaveLength(0)
  })

  it('adds staff only through the server, and they see colleagues but cannot manage the team', async () => {
    // Not even the owner: an invitation has to be accepted, and needs a free seat (D-086).
    await expect(as(sql, eleni, (tx) => tx`INSERT INTO public.memberships (business_id, user_id, role) VALUES (${willow}, ${marcus}, 'admin')`)).rejects.toThrow(/permission denied/)
    await sql`INSERT INTO public.memberships (business_id, user_id, role, title) VALUES (${willow}, ${marcus}, 'admin', 'Operations')`
    const team = await as(sql, marcus, (tx) => tx`SELECT user_id FROM public.memberships WHERE business_id = ${willow}`)
    expect(team).toHaveLength(2)
    const colleague = await as(sql, marcus, (tx) => tx`SELECT full_name FROM public.profiles WHERE id = ${eleni}`)
    expect(colleague).toEqual([{ full_name: 'Eleni Morgan' }])
    expect(await as(sql, marcus, (tx) => tx`UPDATE public.businesses SET name = 'Renamed' WHERE id = ${willow} RETURNING id`)).toHaveLength(0)
    await expect(as(sql, marcus, (tx) => tx`INSERT INTO public.memberships (business_id, user_id, role) VALUES (${willow}, ${outsider}, 'coach')`)).rejects.toThrow(/permission denied/)
  })

  it('lets only the owner set opening hours for everyone (D-059)', async () => {
    const weekdays = [1, 2, 3, 4, 5].map((day) => ({ day, start: 540, end: 1020 }))
    expect(await as(sql, marcus, (tx) => tx`UPDATE public.businesses SET opening_hours = ${tx.json(weekdays)} WHERE id = ${willow} RETURNING id`)).toHaveLength(0)
    expect(await as(sql, eleni, (tx) => tx`UPDATE public.businesses SET opening_hours = ${tx.json(weekdays)} WHERE id = ${willow} RETURNING id`)).toHaveLength(1)
    const seen = await as(sql, marcus, (tx) => tx`SELECT opening_hours FROM public.businesses WHERE id = ${willow}`)
    expect(seen[0]?.opening_hours).toHaveLength(5)
    await expect(sql`UPDATE public.businesses SET opening_hours = '{"day":1}'::jsonb WHERE id = ${willow}`).rejects.toThrow(/businesses_opening_hours_array/)
    await sql`UPDATE public.businesses SET opening_hours = NULL WHERE id = ${willow}`
  })

  it('never lets anyone become an owner or remove themselves through the API', async () => {
    await expect(as(sql, eleni, (tx) => tx`INSERT INTO public.memberships (business_id, user_id, role) VALUES (${willow}, ${outsider}, 'owner')`)).rejects.toThrow(/permission denied/)
    await expect(as(sql, eleni, (tx) => tx`UPDATE public.memberships SET role = 'owner' WHERE business_id = ${willow} AND user_id = ${marcus}`)).rejects.toThrow(/row-level security/)
    expect(await as(sql, eleni, (tx) => tx`DELETE FROM public.memberships WHERE user_id = ${eleni} RETURNING id`)).toHaveLength(0)
  })

  it('removes access as soon as a member is made inactive', async () => {
    await as(sql, eleni, (tx) => tx`UPDATE public.memberships SET status = 'inactive' WHERE business_id = ${willow} AND user_id = ${marcus}`)
    expect(await as(sql, marcus, (tx) => tx`SELECT id FROM public.businesses WHERE id = ${willow}`)).toHaveLength(0)
    // Coming back takes an invitation, and a member can't be swapped for someone else or moved to another business.
    await expect(as(sql, eleni, (tx) => tx`UPDATE public.memberships SET status = 'active' WHERE business_id = ${willow} AND user_id = ${marcus}`)).rejects.toThrow(/Invite this person/)
    await expect(as(sql, eleni, (tx) => tx`UPDATE public.memberships SET user_id = ${outsider} WHERE business_id = ${willow} AND user_id = ${marcus}`)).rejects.toThrow(/permission denied/)
  })

  it('protects package prices and restricts changes to financial staff in the business', async () => {
    const operator = await createUser(sql, 'package-admin@example.com', 'Package Administrator')
    const coach = await createUser(sql, 'package-coach@example.com', 'Package Coach')
    await sql`INSERT INTO public.memberships (business_id, user_id, role, coaches) VALUES
      (${willow}, ${operator}, 'admin', false), (${willow}, ${coach}, 'coach', true)`
    const formats = [{ name: 'Standard', durationMinutes: 60, creditUnits: 100 }, { name: 'Short', durationMinutes: 30, creditUnits: 50 }]
    const insert = (tx: postgres.TransactionSql) => tx<{ id: string }[]>`
      INSERT INTO public.coaching_packages (business_id, name, kind, term_weeks, credit_units, price_cents, session_formats)
      VALUES (${willow}, 'Eight-week bundle', 'fixed', 8, 800, 120000, ${tx.json(formats)}) RETURNING id`
    const [pkg] = await as(sql, eleni, insert)
    expect(await as(sql, operator, (tx) => tx`SELECT price_cents FROM public.coaching_packages WHERE id = ${pkg.id}`)).toEqual([{ price_cents: 120000 }])
    expect(await as(sql, coach, (tx) => tx`SELECT price_cents FROM public.coaching_packages WHERE id = ${pkg.id}`)).toEqual([])
    expect(await as(sql, outsider, (tx) => tx`SELECT price_cents FROM public.coaching_packages WHERE id = ${pkg.id}`)).toEqual([])
    await expect(as(sql, null, (tx) => tx`SELECT price_cents FROM public.coaching_packages`)).rejects.toThrow(/permission denied/)
    await expect(as(sql, operator, insert)).rejects.toThrow(/row-level security/)
    await expect(as(sql, outsider, insert)).rejects.toThrow(/row-level security/)
    expect(await as(sql, operator, (tx) => tx`UPDATE public.coaching_packages SET price_cents = 1 WHERE id = ${pkg.id} RETURNING id`)).toEqual([])
    await sql`UPDATE public.memberships SET financial = true WHERE business_id = ${willow} AND user_id = ${operator}`
    expect(await as(sql, operator, (tx) => tx`UPDATE public.coaching_packages SET price_cents = 125000 WHERE id = ${pkg.id} RETURNING price_cents`)).toEqual([{ price_cents: 125000 }])
    await expect(as(sql, eleni, (tx) => tx`UPDATE public.coaching_packages SET business_id = ${willow} WHERE id = ${pkg.id}`)).rejects.toThrow(/permission denied/)
    await expect(as(sql, eleni, (tx) => tx`DELETE FROM public.coaching_packages WHERE id = ${pkg.id}`)).rejects.toThrow(/permission denied/)
  })

  it('saves valid session formats and keeps archived packages when a selected coach leaves', async () => {
    const coach = await createUser(sql, 'package-selected@example.com', 'Selected Coach')
    const [member] = await sql<{ id: string }[]>`
      INSERT INTO public.memberships (business_id, user_id, role, coaches) VALUES (${willow}, ${coach}, 'coach', true) RETURNING id`
    const [other] = await sql<{ id: string }[]>`SELECT id FROM public.memberships WHERE user_id = ${outsider} AND business_id <> ${willow} LIMIT 1`
    const [pkg] = await as(sql, eleni, (tx) => tx<{ id: string }[]>`
      INSERT INTO public.coaching_packages (business_id, name, kind, credit_units, price_cents, session_formats, eligible_coach_ids)
      VALUES (${willow}, 'Monthly coaching', 'monthly', 400, 40000,
        ${tx.json([{ name: 'Short', durationMinutes: 30, creditUnits: 50 }])}, ARRAY[${member.id}::uuid]) RETURNING id`)
    await expect(as(sql, eleni, (tx) => tx`UPDATE public.coaching_packages SET eligible_coach_ids = ARRAY[${other.id}::uuid] WHERE id = ${pkg.id}`)).rejects.toThrow(/Choose active coaches/)
    await expect(as(sql, eleni, (tx) => tx`UPDATE public.coaching_packages SET credit_units = 25 WHERE id = ${pkg.id}`)).rejects.toThrow(/coaching_packages_formats/)
    await expect(as(sql, eleni, (tx) => tx`UPDATE public.coaching_packages SET session_formats = '[{}]'::jsonb WHERE id = ${pkg.id}`)).rejects.toThrow(/coaching_packages_formats/)
    await expect(as(sql, eleni, (tx) => tx`UPDATE public.coaching_packages SET installment_count = 3, installment_cadence = 'monthly' WHERE id = ${pkg.id}`)).rejects.toThrow(/coaching_packages_installments/)
    await sql`UPDATE public.memberships SET status = 'inactive' WHERE id = ${member.id}`
    expect(await as(sql, eleni, (tx) => tx`UPDATE public.coaching_packages SET archived_at = now() WHERE id = ${pkg.id} RETURNING id`)).toEqual([{ id: pkg.id }])
    await expect(as(sql, eleni, (tx) => tx`UPDATE public.coaching_packages SET archived_at = null WHERE id = ${pkg.id}`)).rejects.toThrow(/Choose active coaches/)
    expect(await as(sql, eleni, (tx) => tx`UPDATE public.coaching_packages SET archived_at = null, eligible_coach_ids = null WHERE id = ${pkg.id} RETURNING archived_at, price_cents`)).toEqual([{ archived_at: null, price_cents: 40000 }])
  })

  it('keeps the reminder trigger away from the API', async () => {
    await expect(as(sql, eleni, (tx) => tx`SELECT private.request_reminders()`)).rejects.toThrow(/permission denied/)
    await expect(as(sql, null, (tx) => tx`SELECT private.request_reminders()`)).rejects.toThrow(/permission denied/)
  })

  it('scopes client contacts and coach assignments to authorized staff', async () => {
    const assigned = await createUser(sql, 'client-assigned@example.com', 'Assigned Coach')
    const unassigned = await createUser(sql, 'client-unassigned@example.com', 'Unassigned Coach')
    const [coach] = await sql<{ id: string }[]>`INSERT INTO public.memberships (business_id, user_id, role, coaches) VALUES (${willow}, ${assigned}, 'coach', true) RETURNING id`
    await sql`INSERT INTO public.memberships (business_id, user_id, role, coaches) VALUES (${willow}, ${unassigned}, 'coach', true)`
    const [other] = await sql<{ id: string }[]>`SELECT id FROM public.memberships WHERE user_id = ${outsider} AND business_id <> ${willow} LIMIT 1`
    const [client] = await as(sql, eleni, (tx) => tx<{ id: string }[]>`
      INSERT INTO public.coaching_clients (business_id, name, coach_membership_id) VALUES (${willow}, 'Test Client', ${coach.id}) RETURNING id`)
    const [guardian] = await as(sql, eleni, (tx) => tx<{ id: string }[]>`
      INSERT INTO public.client_guardians (business_id, client_id, name, email) VALUES (${willow}, ${client.id}, 'Guardian Contact', 'guardian@example.com') RETURNING id`)
    expect(await as(sql, assigned, (tx) => tx`SELECT id FROM public.coaching_clients WHERE id = ${client.id}`)).toEqual([{ id: client.id }])
    expect(await as(sql, assigned, (tx) => tx`SELECT id FROM public.client_guardians WHERE id = ${guardian.id}`)).toEqual([])
    expect(await as(sql, unassigned, (tx) => tx`SELECT id FROM public.coaching_clients WHERE id = ${client.id}`)).toEqual([])
    expect(await as(sql, outsider, (tx) => tx`SELECT id FROM public.coaching_clients WHERE id = ${client.id}`)).toEqual([])
    expect(await as(sql, assigned, (tx) => tx`UPDATE public.coaching_clients SET name = 'Changed' WHERE id = ${client.id} RETURNING id`)).toEqual([])
    await expect(as(sql, eleni, (tx) => tx`UPDATE public.coaching_clients SET coach_membership_id = ${other.id} WHERE id = ${client.id}`)).rejects.toThrow(/Choose an active coach/)
    await as(sql, eleni, (tx) => tx`UPDATE public.coaching_clients SET coach_membership_id = null WHERE id = ${client.id}`)
    expect(await as(sql, assigned, (tx) => tx`SELECT id FROM public.coaching_clients WHERE id = ${client.id}`)).toEqual([])
  })

  it('keeps client files to staff who can see the client, and only lets the server record them (D-070)', async () => {
    const coachUser = await createUser(sql, 'files-coach@example.com', 'Files Coach')
    const otherCoach = await createUser(sql, 'files-other@example.com', 'Other Files Coach')
    const [coach] = await sql<{ id: string }[]>`INSERT INTO public.memberships (business_id, user_id, role, coaches) VALUES (${willow}, ${coachUser}, 'coach', true) RETURNING id`
    await sql`INSERT INTO public.memberships (business_id, user_id, role, coaches) VALUES (${willow}, ${otherCoach}, 'coach', true)`
    const [client] = await as(sql, eleni, (tx) => tx<{ id: string }[]>`
      INSERT INTO public.coaching_clients (business_id, name, coach_membership_id) VALUES (${willow}, 'Files Client', ${coach.id}) RETURNING id`)
    const fileId = randomUUID()
    const path = `${willow}/${client.id}/${fileId}`

    await expect(as(sql, coachUser, (tx) => tx`INSERT INTO public.client_files (id, business_id, client_id, uploaded_by, file_name, path, mime_type)
      VALUES (${fileId}, ${willow}, ${client.id}, ${coachUser}, 'essay.pdf', ${path}, 'application/pdf')`)).rejects.toThrow(/permission denied/)
    await expect(sql`INSERT INTO public.client_files (business_id, client_id, file_name, path, mime_type)
      VALUES (${willow}, ${client.id}, 'bad.pdf', ${`${willow}/${client.id}/elsewhere`}, 'application/pdf')`).rejects.toThrow(/client_files_path/)
    await sql`INSERT INTO public.client_files (id, business_id, client_id, uploaded_by, file_name, path, mime_type)
      VALUES (${fileId}, ${willow}, ${client.id}, ${coachUser}, 'essay.pdf', ${path}, 'application/pdf')`

    // Only the person who started the upload can put the object there, and only while it is pending.
    await expect(as(sql, otherCoach, (tx) => tx`INSERT INTO storage.objects (bucket_id, name) VALUES ('client-files', ${path})`)).rejects.toThrow(/row-level security/)
    await expect(as(sql, coachUser, (tx) => tx`INSERT INTO storage.objects (bucket_id, name) VALUES ('client-files', ${`${willow}/${client.id}/${randomUUID()}`})`)).rejects.toThrow(/row-level security/)
    await as(sql, coachUser, (tx) => tx`INSERT INTO storage.objects (bucket_id, name) VALUES ('client-files', ${path})`)
    await sql`UPDATE public.client_files SET status = 'ready', size_bytes = 1200 WHERE id = ${fileId}`

    for (const reader of [coachUser, eleni]) {
      expect(await as(sql, reader, (tx) => tx`SELECT id FROM public.client_files WHERE id = ${fileId}`)).toEqual([{ id: fileId }])
      expect(await as(sql, reader, (tx) => tx`SELECT name FROM storage.objects WHERE bucket_id = 'client-files'`)).toEqual([{ name: path }])
    }
    for (const reader of [otherCoach, outsider]) {
      expect(await as(sql, reader, (tx) => tx`SELECT id FROM public.client_files WHERE id = ${fileId}`)).toEqual([])
      expect(await as(sql, reader, (tx) => tx`SELECT name FROM storage.objects WHERE bucket_id = 'client-files'`)).toEqual([])
    }
    await expect(as(sql, null, (tx) => tx`SELECT id FROM public.client_files`)).rejects.toThrow(/permission denied/)
    expect(await as(sql, null, (tx) => tx`SELECT name FROM storage.objects WHERE bucket_id = 'client-files'`)).toEqual([])
    await expect(as(sql, coachUser, (tx) => tx`UPDATE public.client_files SET file_name = 'renamed.pdf' WHERE id = ${fileId}`)).rejects.toThrow(/permission denied/)
    await expect(as(sql, eleni, (tx) => tx`DELETE FROM public.client_files WHERE id = ${fileId}`)).rejects.toThrow(/permission denied/)
    expect(await as(sql, otherCoach, (tx) => tx`DELETE FROM storage.objects WHERE name = ${path} RETURNING name`)).toEqual([])
    expect(await as(sql, eleni, (tx) => tx`DELETE FROM storage.objects WHERE name = ${path} RETURNING name`)).toEqual([{ name: path }])

    // Unassigning the coach removes their access to the client's files.
    await sql`UPDATE public.coaching_clients SET coach_membership_id = null WHERE id = ${client.id}`
    expect(await as(sql, coachUser, (tx) => tx`SELECT id FROM public.client_files WHERE id = ${fileId}`)).toEqual([])
  })

  it('snapshots package terms and funds credits once per verified offline payment', async () => {
    // Drizzle configures JSON encoding on its connection. Keep the raw SQL test client separate.
    financeSql = postgres(DB_URL!, { max: 1, prepare: false, onnotice: () => {} })
    const db = drizzle(financeSql, { schema })
    const coachUser = await createUser(sql, 'credit-coach@example.com', 'Credit Coach')
    const [coach] = await sql<{ id: string }[]>`INSERT INTO public.memberships (business_id, user_id, role, coaches) VALUES (${willow}, ${coachUser}, 'coach', true) RETURNING id`
    const [client] = await as(sql, eleni, (tx) => tx<{ id: string }[]>`
      INSERT INTO public.coaching_clients (business_id, name, coach_membership_id) VALUES (${willow}, 'Credit Client', ${coach.id}) RETURNING id`)
    const formats = [{ name: 'Standard', durationMinutes: 60, creditUnits: 100 }]
    const [source] = await sql<{ id: string }[]>`
      INSERT INTO public.coaching_packages (business_id, name, kind, term_weeks, credit_units, price_cents, session_formats, updated_at)
      VALUES (${willow}, 'Test package', 'fixed', 12, 1200, 120000, ${sql.json(formats)}, '2026-11-11T12:00:00.123456Z') RETURNING id`
    const actor = { businessId: willow, clientId: client.id, userId: eleni }
    const input = { id: randomUUID(), packageId: source.id, packageVersion: '2026-11-11T12:00:00.123456Z', startsOn: '2026-11-11' }
    const periodId = await assignClientPackage(db, actor, input)
    expect(await assignClientPackage(db, actor, input)).toBe(periodId)
    expect(await as(sql, coachUser, (tx) => tx`SELECT funded_units, paid_cents FROM public.client_credit_balances(${willow}, ${client.id})`)).toEqual([{ funded_units: 0, paid_cents: null }])
    await sql`UPDATE public.coaching_packages SET price_cents = 180000, updated_at = now() WHERE id = ${source.id}`
    await expect(assignClientPackage(db, actor, { ...input, id: randomUUID() })).rejects.toThrow(/changed or is unavailable/)
    const payment = { id: randomUUID(), periodId, amountCents: 40000, method: 'check' as const, receivedOn: '2026-11-11', reference: 'Test receipt' }
    await expect(recordClientPayment(db, { ...actor, userId: coachUser }, payment)).rejects.toThrow(/financial permission/)
    await recordClientPayment(db, actor, payment)
    await recordClientPayment(db, actor, payment)
    await expect(recordClientPayment(db, actor, { ...payment, id: randomUUID(), amountCents: 90000 })).rejects.toThrow(/remaining balance/)
    await expect(as(sql, eleni, (tx) => tx`UPDATE public.client_credit_payments SET amount_cents = 1 WHERE id = ${payment.id}`)).rejects.toThrow(/permission denied/)
    await expect(as(sql, eleni, (tx) => tx`INSERT INTO public.client_credit_events (business_id, client_id, period_id, kind, credit_units) VALUES (${willow}, ${client.id}, ${periodId}, 'used', 100)`)).rejects.toThrow(/permission denied/)
    await sql`INSERT INTO public.client_credit_events (business_id, client_id, period_id, kind, credit_units) VALUES
      (${willow}, ${client.id}, ${periodId}, 'reserved', 100), (${willow}, ${client.id}, ${periodId}, 'used', 50)`
    expect(await as(sql, eleni, (tx) => tx`SELECT paid_cents, funded_units FROM public.client_credit_balances(${willow}, ${client.id})`)).toEqual([{ paid_cents: 40000, funded_units: 400 }])
    expect(await as(sql, coachUser, (tx) => tx`SELECT paid_cents, funded_units, reserved_units, used_units FROM public.client_credit_balances(${willow}, ${client.id})`)).toEqual([{ paid_cents: null, funded_units: 400, reserved_units: 100, used_units: 50 }])
    expect(await as(sql, coachUser, (tx) => tx`SELECT terms FROM public.client_packages WHERE id = ${input.id}`)).toEqual([])
    expect(await as(sql, outsider, (tx) => tx`SELECT * FROM public.client_credit_balances(${willow}, ${client.id})`)).toEqual([])

    const [monthly] = await sql<{ id: string }[]>`
      INSERT INTO public.coaching_packages (business_id, name, kind, credit_units, price_cents, session_formats, updated_at)
      VALUES (${willow}, 'Monthly test package', 'monthly', 400, 40000, ${sql.json(formats)}, '2026-11-11T12:00:00.123456Z') RETURNING id`
    const monthlyPeriod = await assignClientPackage(db, actor, { ...input, id: randomUUID(), packageId: monthly.id, startsOn: '2026-01-31' })
    await expect(recordClientPayment(db, actor, { ...payment, id: randomUUID(), periodId: monthlyPeriod, amountCents: 20000 })).rejects.toThrow(/full payment/)
    await recordClientPayment(db, actor, { ...payment, id: randomUUID(), periodId: monthlyPeriod })
    expect(await as(sql, eleni, (tx) => tx`SELECT funded_units, ends_on::text AS ends_on FROM public.client_credit_balances(${willow}, ${client.id}) WHERE id = ${monthlyPeriod}`)).toEqual([{ funded_units: 400, ends_on: '2026-02-28' }])
  })

  it('keeps contact requests away from the API (D-067)', async () => {
    await sql`INSERT INTO public.contact_requests (name, email, organization, team_size) VALUES ('Sam', 'sam@corp.example', 'Corp', '26–50')`
    await expect(as(sql, eleni, (tx) => tx`SELECT 1 FROM public.contact_requests`)).rejects.toThrow(/permission denied/)
    await expect(as(sql, null, (tx) => tx`INSERT INTO public.contact_requests (name, email, organization, team_size) VALUES ('x', 'x@x', 'x', 'x')`)).rejects.toThrow(/permission denied/)
    await expect(sql`INSERT INTO public.contact_requests (name, email, organization, team_size) VALUES (${'n'.repeat(200)}, 'a@b', 'c', 'd')`).rejects.toThrow(/contact_requests_lengths/)
  })

  it('shows a guardian only their own student, within their switches, after they accept (D-073)', async () => {
    financeSql ??= postgres(DB_URL!, { max: 1, prepare: false, onnotice: () => {} })
    const db = drizzle(financeSql, { schema })
    const parent = await createUser(sql, 'family-parent@example.com', 'Family Parent')
    const stranger = await createUser(sql, 'family-stranger@example.com', 'Family Stranger')
    await sql`UPDATE auth.users SET email = 'family-parent@example.com' WHERE id = ${parent}`
    const [client, otherClient] = await as(sql, eleni, (tx) => tx<{ id: string }[]>`
      INSERT INTO public.coaching_clients (business_id, name) VALUES (${willow}, 'Family Student'), (${willow}, 'Someone Else') RETURNING id`)
    const [guardian] = await as(sql, eleni, (tx) => tx<{ id: string }[]>`
      INSERT INTO public.client_guardians (business_id, client_id, name, email) VALUES (${willow}, ${client.id}, 'Family Parent', 'Family-Parent@example.com') RETURNING id`)
    const [pkg] = await sql<{ id: string }[]>`
      INSERT INTO public.coaching_packages (business_id, name, kind, term_weeks, credit_units, price_cents, session_formats, updated_at)
      VALUES (${willow}, 'Family Package', 'fixed', 4, 400, 40000, ${sql.json([{ name: 'Standard', durationMinutes: 60, creditUnits: 100 }])}, '2026-11-11T12:00:00Z') RETURNING id`
    const actor = { businessId: willow, clientId: client.id, userId: eleni }
    const periodId = await assignClientPackage(db, actor, { id: randomUUID(), packageId: pkg.id, packageVersion: '2026-11-11T12:00:00Z', startsOn: '2026-11-11' })
    await recordClientPayment(db, actor, { id: randomUUID(), periodId, amountCents: 20000, method: 'check', receivedOn: '2026-11-11', reference: null })
    const ids = [randomUUID(), randomUUID()]
    await sql`
      INSERT INTO public.client_files (id, business_id, client_id, file_name, path, mime_type, status, size_bytes, shared_with_family)
      VALUES (${ids[0]}, ${willow}, ${client.id}, 'shared.pdf', ${`${willow}/${client.id}/${ids[0]}`}, 'application/pdf', 'ready', 10, true),
             (${ids[1]}, ${willow}, ${client.id}, 'notes.pdf', ${`${willow}/${client.id}/${ids[1]}`}, 'application/pdf', 'ready', 10, false)`
    const visibleTo = (user: string) => as(sql, user, async (tx) => ({
      clients: (await tx`SELECT name FROM public.coaching_clients WHERE business_id = ${willow} ORDER BY name`).map((r) => r.name),
      business: (await tx`SELECT name FROM public.businesses WHERE id = ${willow}`).length,
      periods: (await tx`SELECT id FROM public.client_credit_periods WHERE client_id = ${client.id}`).length,
      payments: (await tx`SELECT id FROM public.client_credit_payments WHERE client_id = ${client.id}`).length,
      files: (await tx`SELECT file_name FROM public.client_files WHERE client_id = ${client.id}`).map((r) => r.file_name),
    }))
    const nothing = { clients: [], business: 0, periods: 0, payments: 0, files: [] }

    // Invited but not accepted: nothing yet. Only the invited email can accept.
    const sent = await sendFamilyInvite({ businessId: willow, guardianId: guardian.id, inviter: { id: eleni, name: 'Eleni Morgan', email: 'eleni@example.com' } }, db)
    if ('error' in sent) throw new Error(sent.error)
    const token = sent.url.split('/family/join/')[1]
    expect(await visibleTo(parent)).toEqual(nothing)
    expect(await acceptFamilyInvite({ token }, { id: stranger, email: 'family-stranger@example.com', emailConfirmed: true }, db)).toEqual({ ok: false, reason: 'wrong-email' })
    expect(await acceptFamilyInvite({ token }, { id: parent, email: 'family-parent@example.com', emailConfirmed: true }, db)).toEqual({ ok: true, clientId: client.id })
    expect(await acceptFamilyInvite({ token }, { id: parent, email: 'family-parent@example.com', emailConfirmed: true }, db)).toEqual({ ok: false, reason: 'gone' })

    // Accepted: their student, the business, credits and shared files only. Never the other client.
    expect(await visibleTo(parent)).toEqual({ clients: ['Family Student'], business: 1, periods: 1, payments: 1, files: ['shared.pdf'] })
    expect(await visibleTo(stranger)).toEqual(nothing)
    expect(await as(sql, parent, (tx) => tx`SELECT id FROM public.coaching_clients WHERE id = ${otherClient.id}`)).toEqual([])
    expect(await as(sql, parent, (tx) => tx`SELECT id FROM public.client_guardians`)).toEqual([])
    expect(await as(sql, parent, (tx) => tx`SELECT funded_units FROM public.client_credit_balances(${willow}, ${client.id})`)).toEqual([{ funded_units: 200 }])
    expect(await as(sql, parent, (tx) => tx`SELECT email FROM public.family_access`)).toEqual([{ email: 'family-parent@example.com' }])
    // Downloads follow the same rule: the shared file's stored object, never the private one.
    await sql`INSERT INTO storage.objects (bucket_id, name) VALUES ('client-files', ${`${willow}/${client.id}/${ids[0]}`}), ('client-files', ${`${willow}/${client.id}/${ids[1]}`})`
    expect(await as(sql, parent, (tx) => tx`SELECT name FROM storage.objects WHERE bucket_id = 'client-files' AND name LIKE ${`${willow}/${client.id}/%`}`))
      .toEqual([{ name: `${willow}/${client.id}/${ids[0]}` }])

    // Read-only: guardians can't change their access, their switches, or the student's record.
    await expect(as(sql, parent, (tx) => tx`UPDATE public.family_access SET can_book = true`)).rejects.toThrow(/permission denied/)
    await expect(as(sql, parent, (tx) => tx`SELECT token_hash FROM public.family_access`)).rejects.toThrow(/permission denied/)
    expect(await as(sql, parent, (tx) => tx`UPDATE public.coaching_clients SET name = 'Changed' WHERE id = ${client.id} RETURNING id`)).toEqual([])

    // Switching off credits hides credits and payments; turning access off hides everything.
    const [access] = await sql<{ id: string }[]>`SELECT id FROM public.family_access WHERE guardian_id = ${guardian.id}`
    await setFamilyPermissions(willow, access.id, { canViewSessions: true, canViewCredits: false, canReschedule: true, canBook: true }, db)
    expect(await visibleTo(parent)).toMatchObject({ clients: ['Family Student'], periods: 0, payments: 0 })
    expect(await revokeFamilyAccess(willow, access.id, db)).toBe(true)
    expect(await visibleTo(parent)).toEqual(nothing)

    // The guardian contact has to belong to the client the access is for.
    await expect(sql`INSERT INTO public.family_access (business_id, client_id, guardian_id, email) VALUES (${willow}, ${otherClient.id}, ${guardian.id}, 'x@example.com')`)
      .rejects.toThrow(/must belong to this client/)
  })

  it('takes card payments for packages once, within the price, and keeps links and fees from families (D-076)', async () => {
    financeSql ??= postgres(DB_URL!, { max: 1, prepare: false, onnotice: () => {} })
    const db = drizzle(financeSql, { schema })
    const parent = await createUser(sql, 'card-parent@example.com', 'Card Parent')
    const coachUser = await createUser(sql, 'card-coach@example.com', 'Card Coach')
    const adminUser = await createUser(sql, 'card-admin@example.com', 'Card Admin')
    const [coach] = await sql<{ id: string }[]>`INSERT INTO public.memberships (business_id, user_id, role, coaches) VALUES (${willow}, ${coachUser}, 'coach', true) RETURNING id`
    await sql`INSERT INTO public.memberships (business_id, user_id, role, financial) VALUES (${willow}, ${adminUser}, 'admin', false)`
    const [client] = await as(sql, eleni, (tx) => tx<{ id: string }[]>`
      INSERT INTO public.coaching_clients (business_id, name, coach_membership_id) VALUES (${willow}, 'Card Student', ${coach.id}) RETURNING id`)
    const [guardian] = await as(sql, eleni, (tx) => tx<{ id: string }[]>`
      INSERT INTO public.client_guardians (business_id, client_id, name, email) VALUES (${willow}, ${client.id}, 'Card Parent', 'Card-Parent@example.com') RETURNING id`)
    const [pkg] = await sql<{ id: string }[]>`
      INSERT INTO public.coaching_packages (business_id, name, kind, term_weeks, credit_units, price_cents, installment_count, installment_cadence, session_formats, updated_at)
      VALUES (${willow}, 'Card Package', 'fixed', 12, 1200, 100000, 3, 'monthly', ${sql.json([{ name: 'Standard', durationMinutes: 60, creditUnits: 100 }])}, '2026-11-11T12:00:00Z') RETURNING id`
    const actor = { businessId: willow, clientId: client.id, userId: eleni }
    const periodId = await assignClientPackage(db, actor, { id: randomUUID(), packageId: pkg.id, packageVersion: '2026-11-11T12:00:00Z', startsOn: '2026-11-11' })

    // Only staff trusted with money can send a payment link; the link is shown once and only its hash kept.
    const input = { clientId: client.id, periodId, contact: { guardianId: guardian.id }, invite: true, allowInstalments: true, stripeAccountId: 'acct_test' }
    await expect(createPaymentRequest(db, { businessId: willow, userId: coachUser }, input)).rejects.toThrow(CardPaymentError)
    await expect(createPaymentRequest(db, { businessId: willow, userId: adminUser }, input)).rejects.toThrow(/financial permission/)
    await expect(createPaymentRequest(db, { businessId: willow, userId: eleni }, { ...input, contact: 'client' })).rejects.toThrow(/Add an email address to the client/)
    const link = await createPaymentRequest(db, { businessId: willow, userId: eleni }, input)
    expect(link.sentTo).toBe('card-parent@example.com')
    const token = link.url.split('/pay/')[1]
    const [row] = await sql<{ token_hash: string; invite_guardian_id: string }[]>`SELECT token_hash, invite_guardian_id FROM public.client_payment_requests WHERE id = ${link.id}`
    expect(row.token_hash).toBe(hashToken(token))
    expect(row.invite_guardian_id).toBe(guardian.id)
    const page = await findPaymentRequest(token, db)
    expect(page).toMatchObject({ status: 'open', remainingCents: 100000, paidCents: 0 })
    expect(page!.options.map((o) => o.kind)).toEqual(['full', 'instalments'])
    expect(await findPaymentRequest('x'.repeat(43), db)).toBeNull()

    // Owners and administrators can see links but never their token; coaches, families and visitors see nothing.
    expect(await as(sql, adminUser, (tx) => tx`SELECT id, sent_to FROM public.client_payment_requests WHERE id = ${link.id}`)).toEqual([{ id: link.id, sent_to: 'card-parent@example.com' }])
    await expect(as(sql, eleni, (tx) => tx`SELECT token_hash FROM public.client_payment_requests`)).rejects.toThrow(/permission denied/)
    expect(await as(sql, coachUser, (tx) => tx`SELECT id FROM public.client_payment_requests`)).toEqual([])
    expect(await as(sql, parent, (tx) => tx`SELECT id FROM public.client_payment_requests`)).toEqual([])
    await expect(as(sql, null, (tx) => tx`SELECT id FROM public.client_payment_requests`)).rejects.toThrow(/permission denied/)
    await expect(as(sql, eleni, (tx) => tx`UPDATE public.client_payment_requests SET allow_instalments = false`)).rejects.toThrow(/permission denied/)
    await expect(as(sql, eleni, (tx) => tx`
      INSERT INTO public.client_payment_requests (business_id, client_id, period_id, token_hash) VALUES (${willow}, ${client.id}, ${periodId}, 'x')`)).rejects.toThrow(/permission denied/)
    // A link can only invite a guardian of the same client.
    const [other] = await sql<{ id: string }[]>`SELECT id FROM public.client_guardians WHERE client_id <> ${client.id} LIMIT 1`
    await expect(sql`UPDATE public.client_payment_requests SET invite_guardian_id = ${other.id} WHERE id = ${link.id}`).rejects.toThrow(/must belong to this client/)

    // The first instalment funds a third of the credits; the same Stripe payment never records twice.
    await sql`UPDATE public.client_payment_requests SET stripe_account_id = 'acct_test', stripe_subscription_id = 'sub_card1', plan_instalments = 3, plan_cadence = 'monthly', plan_status = 'active' WHERE id = ${link.id}`
    const pay = (amountCents: number, ids: { pi?: string; inv?: string }) => db.transaction((tx) => recordCardPayment(tx, {
      requestId: link.id, amountCents, paymentIntentId: ids.pi ?? null, invoiceId: ids.inv ?? null, paidAt: new Date('2026-11-12T20:00:00Z') }))
    const first = await pay(33334, { pi: 'pi_card1', inv: 'in_card1' })
    expect(first).toMatchObject({ amountCents: 33334, overpaidCents: 0, remainingCents: 66666, fullyPaid: false, firstPayment: true })
    expect(await pay(33334, { pi: 'pi_card1', inv: 'in_card1' })).toBeNull()
    expect(await pay(33334, { inv: 'in_card1' })).toBeNull()
    expect(await sql`SELECT amount_cents, method, reference, received_on::text FROM public.client_credit_payments WHERE request_id = ${link.id}`)
      .toEqual([{ amount_cents: 33334, method: 'card', reference: 'Instalment 1 of 3', received_on: '2026-11-12' }])
    expect(await as(sql, eleni, (tx) => tx`SELECT funded_units, paid_cents FROM public.client_credit_balances(${willow}, ${client.id}) WHERE id = ${periodId}`)).toEqual([{ funded_units: 400, paid_cents: 33334 }])
    expect((await findPaymentRequest(token, db))?.status).toBe('plan')

    // Nothing is ever recorded beyond the price: the excess is reported so it can be refunded.
    await recordClientPayment(db, actor, { id: randomUUID(), periodId, amountCents: 50000, method: 'check', receivedOn: '2026-11-13', reference: null })
    const last = await pay(33333, { pi: 'pi_card2', inv: 'in_card2' })
    expect(last).toMatchObject({ amountCents: 16666, overpaidCents: 16667, remainingCents: 0, fullyPaid: true, paymentIntentId: 'pi_card2' })
    expect(await pay(33333, { pi: 'pi_card3', inv: 'in_card3' })).toMatchObject({ paymentId: null, amountCents: 0, overpaidCents: 33333, fullyPaid: true })
    expect(await as(sql, eleni, (tx) => tx`SELECT funded_units, paid_cents FROM public.client_credit_balances(${willow}, ${client.id}) WHERE id = ${periodId}`)).toEqual([{ funded_units: 1200, paid_cents: 100000 }])
    await sql`UPDATE public.client_payment_requests SET plan_status = 'completed' WHERE id = ${link.id}`
    expect((await findPaymentRequest(token, db))?.status).toBe('paid')

    // A refund in Stripe is noted on the payment (never more than was recorded); funded credits stay.
    await db.transaction((tx) => applyPackageRefund(tx, { payment_intent: 'pi_card2', amount_refunded: 33333 } as Parameters<typeof applyPackageRefund>[1]))
    expect(await sql`SELECT refunded_cents, refunded_at IS NOT NULL AS noted FROM public.client_credit_payments WHERE stripe_payment_intent_id = 'pi_card2'`).toEqual([{ refunded_cents: 16666, noted: true }])

    // Card rows need a Stripe id, offline rows can't have one, and staff can't write either through the API.
    await expect(sql`INSERT INTO public.client_credit_payments (id, business_id, client_id, period_id, amount_cents, method, received_on) VALUES (${randomUUID()}, ${willow}, ${client.id}, ${periodId}, 1, 'card', '2026-11-13')`).rejects.toThrow(/client_credit_payments_card/)
    await expect(sql`INSERT INTO public.client_credit_payments (id, business_id, client_id, period_id, amount_cents, method, received_on, stripe_payment_intent_id) VALUES (${randomUUID()}, ${willow}, ${client.id}, ${periodId}, 1, 'cash', '2026-11-13', 'pi_x')`).rejects.toThrow(/client_credit_payments_card/)

    // Families who can see payments see the card payment, but not Stripe's fee.
    await sql`UPDATE public.client_credit_payments SET stripe_fee_cents = 1000 WHERE stripe_payment_intent_id = 'pi_card1'`
    await sql`INSERT INTO public.family_access (business_id, client_id, guardian_id, email, user_id, accepted_at) VALUES (${willow}, ${client.id}, ${guardian.id}, 'card-parent@example.com', ${parent}, now())`
    expect((await as(sql, parent, (tx) => tx`SELECT method, amount_cents FROM public.client_credit_payments WHERE client_id = ${client.id} AND method = 'card'`)).length).toBe(2)
    await expect(as(sql, parent, (tx) => tx`SELECT stripe_fee_cents FROM public.client_credit_payments`)).rejects.toThrow(/permission denied/)

    // A paid package takes no new links; turning a link off is once, and only for staff trusted with money.
    await expect(createPaymentRequest(db, { businessId: willow, userId: eleni }, { ...input, contact: null, invite: false })).rejects.toThrow(/nothing left to pay/)
    await expect(cancelPaymentRequest(db, { businessId: willow, userId: coachUser }, link.id)).rejects.toThrow(/financial permission/)
    await cancelPaymentRequest(db, { businessId: willow, userId: eleni }, link.id)
    await expect(cancelPaymentRequest(db, { businessId: willow, userId: eleni }, link.id)).rejects.toThrow(/already turned off/)
    await sql`DELETE FROM public.memberships WHERE user_id IN (${coachUser}, ${adminUser})` // later tests count Willow's team
  })

  describe('team dashboard (D-074)', () => {
    let db: ReturnType<typeof drizzle<typeof schema>>
    let admin: string
    let coachA: string
    let coachB: string
    let coachAMember: string
    let coachBMember: string
    let adminMember: string
    let ownerMember: string
    const family = { contactName: 'Dana Reed', contactEmail: 'dana.reed@example.com', contactPhone: '555 0100', relationship: 'Parent', studentName: 'Maya Reed', studentGrade: '9', subjects: ['Algebra', 'SAT Math'], goals: 'Catch up before finals', availabilityNotes: '', timezone: 'America/Chicago' }

    beforeAll(async () => {
      financeSql ??= postgres(DB_URL!, { max: 1, prepare: false, onnotice: () => {} })
      db = drizzle(financeSql, { schema })
      admin = await createUser(sql, 'dash-admin@example.com', 'Dash Admin')
      coachA = await createUser(sql, 'dash-coach-a@example.com', 'Coach Ana')
      coachB = await createUser(sql, 'dash-coach-b@example.com', 'Coach Ben')
      const member = async (user: string, role: string, coaches: boolean) =>
        (await sql<{ id: string }[]>`INSERT INTO public.memberships (business_id, user_id, role, coaches) VALUES (${willow}, ${user}, ${role}, ${coaches}) RETURNING id`)[0].id
      adminMember = await member(admin, 'admin', false)
      coachAMember = await member(coachA, 'coach', true)
      coachBMember = await member(coachB, 'coach', true)
      ownerMember = (await sql<{ id: string }[]>`SELECT id FROM public.memberships WHERE business_id = ${willow} AND user_id = ${eleni}`)[0].id
    })

    it('keeps coach pay to the owner alone', async () => {
      const [rate] = await as(sql, eleni, (tx) => tx<{ id: string }[]>`
        INSERT INTO public.coach_pay_rates (business_id, membership_id, effective_from, method, amount_cents, created_by)
        VALUES (${willow}, ${coachAMember}, '2026-01-01', 'hourly', 4000, ${eleni}) RETURNING id`)
      expect(await as(sql, eleni, (tx) => tx`SELECT method, amount_cents FROM public.coach_pay_rates WHERE id = ${rate.id}`)).toEqual([{ method: 'hourly', amount_cents: 4000 }])
      // Administrators and coaches, including the coach the rate is about, read nothing.
      for (const user of [admin, coachA, coachB, outsider]) expect(await as(sql, user, (tx) => tx`SELECT id FROM public.coach_pay_rates`)).toEqual([])
      await expect(as(sql, null, (tx) => tx`SELECT id FROM public.coach_pay_rates`)).rejects.toThrow(/permission denied/)
      await expect(as(sql, admin, (tx) => tx`
        INSERT INTO public.coach_pay_rates (business_id, membership_id, effective_from, method, amount_cents, created_by) VALUES (${willow}, ${coachAMember}, '2026-02-01', 'hourly', 9900, ${admin})`)).rejects.toThrow(/row-level security/)
      expect(await as(sql, admin, (tx) => tx`UPDATE public.coach_pay_rates SET amount_cents = 1 WHERE id = ${rate.id} RETURNING id`)).toEqual([])
      expect(await as(sql, coachA, (tx) => tx`DELETE FROM public.coach_pay_rates WHERE id = ${rate.id} RETURNING id`)).toEqual([])
      // The owner can't file a rate under someone else's name, for another business's member, or in an impossible shape.
      await expect(as(sql, eleni, (tx) => tx`
        INSERT INTO public.coach_pay_rates (business_id, membership_id, effective_from, method, amount_cents, created_by) VALUES (${willow}, ${coachAMember}, '2026-03-01', 'hourly', 1, ${admin})`)).rejects.toThrow(/row-level security/)
      const [other] = await sql<{ id: string }[]>`SELECT id FROM public.memberships WHERE user_id = ${outsider} AND business_id <> ${willow} LIMIT 1`
      await expect(as(sql, eleni, (tx) => tx`
        INSERT INTO public.coach_pay_rates (business_id, membership_id, effective_from, method, amount_cents, created_by) VALUES (${willow}, ${other.id}, '2026-03-01', 'hourly', 1, ${eleni})`)).rejects.toThrow(/Choose someone from this business/)
      await expect(as(sql, eleni, (tx) => tx`
        INSERT INTO public.coach_pay_rates (business_id, membership_id, effective_from, method, amount_cents, percent_bps, created_by) VALUES (${willow}, ${coachAMember}, '2026-03-01', 'percent', 100, 4000, ${eleni})`)).rejects.toThrow(/coach_pay_rates_amounts/)
      await expect(as(sql, eleni, (tx) => tx`
        INSERT INTO public.coach_pay_rates (business_id, membership_id, effective_from, method, amount_cents, format_overrides, created_by)
        VALUES (${willow}, ${coachAMember}, '2026-03-01', 'hourly', 100, ${sql.json([{ formatName: 'Standard', amountCents: 1 }])}, ${eleni})`)).rejects.toThrow(/coach_pay_rates_overrides/)
      await expect(as(sql, eleni, (tx) => tx`
        INSERT INTO public.coach_pay_rates (business_id, membership_id, effective_from, method, amount_cents, created_by) VALUES (${willow}, ${coachAMember}, '2026-01-01', 'hourly', 5000, ${eleni})`)).rejects.toThrow(/coach_pay_rates_member_from_key/)
    })

    it('stops a salary on the day someone leaves the team', async () => {
      const leaver = await createUser(sql, 'dash-leaver@example.com', 'Salaried Leaver')
      const [m] = await sql<{ id: string }[]>`INSERT INTO public.memberships (business_id, user_id, role, coaches) VALUES (${willow}, ${leaver}, 'coach', true) RETURNING id`
      await sql`INSERT INTO public.coach_pay_rates (business_id, membership_id, effective_from, method, amount_cents) VALUES
        (${willow}, ${m.id}, '2026-01-01', 'salary', 300000), (${willow}, ${m.id}, '2099-01-01', 'salary', 400000)`
      await as(sql, eleni, (tx) => tx`UPDATE public.memberships SET status = 'inactive' WHERE id = ${m.id}`)
      const rates = await sql`SELECT effective_from = (now() AT TIME ZONE 'America/New_York')::date AS today, method, amount_cents FROM public.coach_pay_rates WHERE membership_id = ${m.id} ORDER BY effective_from`
      expect(rates).toEqual([{ today: false, method: 'salary', amount_cents: 300000 }, { today: true, method: 'salary', amount_cents: 0 }])
      // Someone paid by the hour needs no closing entry: no sessions, no pay.
      await as(sql, eleni, (tx) => tx`UPDATE public.memberships SET status = 'inactive' WHERE id = ${coachBMember}`)
      expect(await sql`SELECT 1 FROM public.coach_pay_rates WHERE membership_id = ${coachBMember}`).toEqual([])
      await sql`UPDATE public.memberships SET status = 'active' WHERE id = ${coachBMember}`
    })

    it('takes public inquiries only through the server, when the form is on, at a limited rate', async () => {
      await expect(as(sql, null, (tx) => tx`SELECT id FROM public.inquiries`)).rejects.toThrow(/permission denied/)
      await expect(as(sql, null, (tx) => tx`
        INSERT INTO public.inquiries (business_id, contact_name, contact_email, student_name, source) VALUES (${willow}, 'Bot', 'bot@example.com', 'Bot Student', 'form')`)).rejects.toThrow(/permission denied/)
      await expect(as(sql, null, (tx) => tx`SELECT business_id FROM public.intake_settings`)).rejects.toThrow(/permission denied/)
      expect(await submitInquiry(db, willow, family, [])).toEqual({ closed: true })

      // Coaches can't see or switch on the form; administrators can.
      await expect(as(sql, coachA, (tx) => tx`INSERT INTO public.intake_settings (business_id, enabled) VALUES (${willow}, true)`)).rejects.toThrow(/row-level security/)
      await as(sql, admin, (tx) => tx`INSERT INTO public.intake_settings (business_id, enabled, intro) VALUES (${willow}, true, 'Tell us about your student.')`)
      expect(await as(sql, coachA, (tx) => tx`SELECT enabled FROM public.intake_settings`)).toEqual([])
      expect(await as(sql, eleni, (tx) => tx`SELECT enabled FROM public.intake_settings`)).toEqual([{ enabled: true }])

      const first = await submitInquiry(db, willow, family, [{ questionId: 'abc123', label: 'How did you hear about us?', value: 'A friend' }])
      expect(first).toHaveProperty('id')
      expect(await sql`SELECT kind, actor_id, data FROM public.inquiry_events WHERE inquiry_id = ${(first as { id: string }).id}`).toEqual([{ kind: 'created', actor_id: null, data: { source: 'form' } }])
      await submitInquiry(db, willow, { ...family, studentName: 'Leo Reed' }, [])
      await submitInquiry(db, willow, { ...family, studentName: 'Ivy Reed' }, [])
      expect(await submitInquiry(db, willow, { ...family, studentName: 'One Too Many' }, [])).toEqual({ limited: 'email' })
      expect(await submitInquiry(db, willow, { ...family, contactEmail: 'someone.else@example.com' }, [])).toHaveProperty('id')
      // Lower-cased on the way in, so the limit can't be dodged with capitals.
      expect(await submitInquiry(db, willow, { ...family, contactEmail: 'Dana.Reed@Example.com' }, [])).toEqual({ limited: 'email' })
      await sql`INSERT INTO public.inquiries (business_id, contact_name, contact_email, student_name, source)
        SELECT ${willow}, 'Flood', 'flood' || n || '@example.com', 'Flood Student', 'form' FROM generate_series(1, ${MAX_INQUIRIES_PER_BUSINESS_PER_HOUR}) n`
      expect(await submitInquiry(db, willow, { ...family, contactEmail: 'late@example.com' }, [])).toEqual({ limited: 'business' })
      await sql`DELETE FROM public.inquiries WHERE contact_name = 'Flood'`
    })

    it('shows inquiries to owners and administrators, and to a coach only when they are proposed', async () => {
      const [inquiry] = await sql<{ id: string }[]>`SELECT id FROM public.inquiries WHERE business_id = ${willow} AND student_name = 'Maya Reed'`
      const visible = (user: string) => as(sql, user, (tx) => tx`SELECT id FROM public.inquiries WHERE id = ${inquiry.id}`)
      expect(await visible(eleni)).toEqual([{ id: inquiry.id }])
      expect(await visible(admin)).toEqual([{ id: inquiry.id }])
      for (const user of [coachA, coachB, outsider]) expect(await visible(user)).toEqual([])
      // A parent with family portal access is signed in, but isn't staff: nothing.
      const [parent] = await sql<{ id: string }[]>`SELECT id FROM auth.users WHERE email = 'family-parent@example.com'`
      expect(parent).toBeDefined()
      expect(await as(sql, parent.id, (tx) => tx`SELECT id FROM public.inquiries`)).toEqual([])
      expect(await as(sql, parent.id, (tx) => tx`SELECT id FROM public.inquiry_events`)).toEqual([])
      expect(await as(sql, parent.id, (tx) => tx`SELECT id FROM public.coach_pay_rates`)).toEqual([])

      // An administrator proposes Ana through the API: the trigger validates and logs it under their name.
      await expect(as(sql, admin, (tx) => tx`UPDATE public.inquiries SET coach_membership_id = ${adminMember} WHERE id = ${inquiry.id}`)).rejects.toThrow(/Choose an active coach/)
      await expect(as(sql, admin, (tx) => tx`UPDATE public.inquiries SET owner_membership_id = ${coachAMember} WHERE id = ${inquiry.id}`)).rejects.toThrow(/owner or administrator/)
      await as(sql, admin, (tx) => tx`UPDATE public.inquiries SET coach_membership_id = ${coachAMember}, owner_membership_id = ${adminMember}, stage = 'matching' WHERE id = ${inquiry.id}`)
      expect(await sql`SELECT kind, actor_id, data FROM public.inquiry_events WHERE inquiry_id = ${inquiry.id} AND kind <> 'created' ORDER BY kind`).toEqual([
        { kind: 'assigned', actor_id: admin, data: { ownerFrom: null, ownerTo: adminMember, coachFrom: null, coachTo: coachAMember } },
        { kind: 'stage', actor_id: admin, data: { from: 'new', to: 'matching' } },
      ])
      expect(await visible(coachA)).toEqual([{ id: inquiry.id }])
      expect(await visible(coachB)).toEqual([])
      expect(await as(sql, coachA, (tx) => tx`SELECT student_name FROM public.inquiries`)).toEqual([{ student_name: 'Maya Reed' }])

      // The proposed coach can read it and its timeline, but can't move it, reassign it or delete it.
      expect(await as(sql, coachA, (tx) => tx`UPDATE public.inquiries SET stage = 'offer' WHERE id = ${inquiry.id} RETURNING id`)).toEqual([])
      expect(await as(sql, coachA, (tx) => tx`UPDATE public.inquiries SET coach_membership_id = null WHERE id = ${inquiry.id} RETURNING id`)).toEqual([])
      expect(await as(sql, coachA, (tx) => tx`DELETE FROM public.inquiries WHERE id = ${inquiry.id} RETURNING id`)).toEqual([])
      expect((await as(sql, coachA, (tx) => tx`SELECT kind FROM public.inquiry_events WHERE inquiry_id = ${inquiry.id}`)).length).toBe(3)
      expect(await as(sql, coachB, (tx) => tx`SELECT kind FROM public.inquiry_events`)).toEqual([])
      const note = (user: string, kind: string, actor = user) => as(sql, user, (tx) => tx`
        INSERT INTO public.inquiry_events (business_id, inquiry_id, actor_id, kind, data) VALUES (${willow}, ${inquiry.id}, ${actor}, ${kind}, ${sql.json({ text: 'Spoke to mum.' })}) RETURNING kind`)
      expect(await note(coachA, 'note')).toEqual([{ kind: 'note' }])
      await expect(note(coachA, 'stage')).rejects.toThrow(/row-level security/)
      await expect(note(coachA, 'note', admin)).rejects.toThrow(/row-level security/)
      await expect(note(coachB, 'note')).rejects.toThrow(/row-level security/)
      await expect(note(outsider, 'note')).rejects.toThrow(/row-level security/)
      expect(await note(admin, 'note')).toEqual([{ kind: 'note' }])
      await expect(note(admin, 'converted')).rejects.toThrow(/row-level security/)
      // The timeline is append-only for everyone.
      await expect(as(sql, eleni, (tx) => tx`UPDATE public.inquiry_events SET data = '{}'`)).rejects.toThrow(/permission denied/)
      await expect(as(sql, eleni, (tx) => tx`DELETE FROM public.inquiry_events`)).rejects.toThrow(/permission denied/)

      // Enrolling is the server's job: through the API nobody can attach a client or claim the stage.
      const [client] = await sql<{ id: string }[]>`SELECT id FROM public.coaching_clients WHERE business_id = ${willow} LIMIT 1`
      await expect(as(sql, eleni, (tx) => tx`UPDATE public.inquiries SET client_id = ${client.id} WHERE id = ${inquiry.id}`)).rejects.toThrow(/permission denied/)
      await expect(as(sql, eleni, (tx) => tx`UPDATE public.inquiries SET stage = 'enrolled' WHERE id = ${inquiry.id}`)).rejects.toThrow(/inquiries_enrolled_client/)
      await expect(as(sql, eleni, (tx) => tx`UPDATE public.inquiries SET stage = 'lost' WHERE id = ${inquiry.id}`)).rejects.toThrow(/inquiries_lost_reason/)
      await expect(as(sql, eleni, (tx) => tx`
        INSERT INTO public.inquiries (business_id, contact_name, contact_email, student_name, source) VALUES (${willow}, 'Faked', 'faked@example.com', 'Faked Form', 'form')`)).rejects.toThrow(/row-level security/)
      await expect(as(sql, outsider, (tx) => tx`
        INSERT INTO public.inquiries (business_id, contact_name, contact_email, student_name, source) VALUES (${willow}, 'Out', 'out@example.com', 'Out Sider', 'staff')`)).rejects.toThrow(/row-level security/)
    })

    it('runs intake changes as checked transactions that keep the timeline', async () => {
      const owner = { businessId: willow, userId: eleni }
      await expect(addInquiry(db, { businessId: willow, userId: coachA }, family)).rejects.toThrow(/Only owners and administrators/)
      await expect(addInquiry(db, { businessId: willow, userId: outsider }, family)).rejects.toThrow(/no longer have access/)
      const id = await addInquiry(db, owner, { ...family, contactEmail: 'walk.in@example.com', studentName: 'Sam Walker', relationship: 'Self', contactName: 'Sam Walker' })
      expect(await sql`SELECT stage, source, owner_membership_id FROM public.inquiries WHERE id = ${id}`).toEqual([{ stage: 'new', source: 'staff', owner_membership_id: ownerMember }])
      expect(await sql`SELECT kind, actor_id FROM public.inquiry_events WHERE inquiry_id = ${id}`).toEqual([{ kind: 'created', actor_id: eleni }])

      // Proposing a coach for a new inquiry starts matching, and reports the change for the email.
      expect(await assignInquiry(db, owner, id, { coachId: coachAMember })).toEqual({ newCoachId: coachAMember })
      expect(await assignInquiry(db, owner, id, { coachId: coachAMember })).toEqual({ newCoachId: null })
      expect(await sql`SELECT stage, coach_membership_id FROM public.inquiries WHERE id = ${id}`).toEqual([{ stage: 'matching', coach_membership_id: coachAMember }])
      await expect(assignInquiry(db, owner, id, { coachId: adminMember })).rejects.toThrow(/Choose an active coach/)
      await expect(assignInquiry(db, { businessId: willow, userId: coachA }, id, { coachId: coachBMember })).rejects.toThrow(/Only owners and administrators/)

      await expect(moveInquiry(db, owner, id, 'lost')).rejects.toThrow(/Choose why/)
      await moveInquiry(db, owner, id, 'lost', { lostReason: 'Price' })
      await expect(assignInquiry(db, owner, id, { coachId: coachBMember })).rejects.toThrow(/closed/)
      await expect(convertInquiry(db, owner, id)).rejects.toThrow(/Reopen it/)
      await moveInquiry(db, owner, id, 'matching')
      expect(await sql`SELECT stage, lost_reason FROM public.inquiries WHERE id = ${id}`).toEqual([{ stage: 'matching', lost_reason: null }])

      // The first call: a plain guest booking with the proposed coach, linked both ways.
      const soon = new Date(Date.now() + 3 * 86_400_000)
      const call = { startsAt: soon, durationMinutes: 30, locationType: 'video_link' as const, locationDetail: 'https://meet.example.com/first' }
      await expect(reserveFirstCall(db, { businessId: willow, userId: coachA }, id, call)).rejects.toThrow(/Only owners and administrators/)
      await expect(reserveFirstCall(db, owner, id, { ...call, startsAt: new Date(Date.now() - 60_000) })).rejects.toThrow(/in the future/)
      const bookingId = await reserveFirstCall(db, owner, id, call)
      expect(await sql`SELECT title, status, guest_name, guest_email, host_membership_id, inquiry_id, booking_page_id, coaching_client_id, payment_status FROM public.bookings WHERE id = ${bookingId}`).toEqual([{
        title: 'First call', status: 'confirmed', guest_name: 'Sam Walker', guest_email: 'walk.in@example.com', host_membership_id: coachAMember, inquiry_id: id,
        booking_page_id: null, coaching_client_id: null, payment_status: 'not_required' }])
      expect(await sql`SELECT stage, first_call_booking_id FROM public.inquiries WHERE id = ${id}`).toEqual([{ stage: 'first_call', first_call_booking_id: bookingId }])
      await expect(reserveFirstCall(db, owner, id, { ...call, startsAt: new Date(soon.getTime() + 86_400_000) })).rejects.toThrow(/already booked/)
      // A second family can't be given the same coach at the same time: the database refuses the overlap.
      const other = await addInquiry(db, owner, { ...family, contactEmail: 'second@example.com', studentName: 'Second Student' })
      await assignInquiry(db, owner, other, { coachId: coachAMember })
      await expect(reserveFirstCall(db, owner, other, call)).rejects.toThrow(/just taken/)
      // The link can't be pointed at a booking that isn't this inquiry's call.
      await expect(sql`UPDATE public.inquiries SET first_call_booking_id = ${bookingId} WHERE id = ${other}`).rejects.toThrow(/booking made for this inquiry/)

      // The outcome: the coach who took the call, or a manager; not another coach.
      await expect(recordFirstCallOutcome(db, { businessId: willow, userId: coachB }, id, 'good_fit', null)).rejects.toThrow(/proposed coach/)
      await expect(addInquiryNote(db, { businessId: willow, userId: coachB }, id, 'Not mine')).rejects.toThrow(/proposed coach/)
      await recordFirstCallOutcome(db, { businessId: willow, userId: coachA }, id, 'good_fit', 'Keen to start.')
      await addInquiryNote(db, { businessId: willow, userId: coachA }, id, 'Prefers evenings.')
      await setNextAction(db, owner, id, 'Send pricing', '2026-12-01')
      await moveInquiry(db, owner, id, 'offer')

      // Enrolling: one client, no guardian for a student who wrote in themself, history linked. Once.
      const clientId = await convertInquiry(db, owner, id)
      expect(await sql`SELECT name, email, coach_membership_id FROM public.coaching_clients WHERE id = ${clientId}`).toEqual([{ name: 'Sam Walker', email: 'walk.in@example.com', coach_membership_id: coachAMember }])
      expect(await sql`SELECT 1 FROM public.client_guardians WHERE client_id = ${clientId}`).toEqual([])
      expect(await sql`SELECT stage, client_id, next_action FROM public.inquiries WHERE id = ${id}`).toEqual([{ stage: 'enrolled', client_id: clientId, next_action: null }])
      await expect(convertInquiry(db, owner, id)).rejects.toThrow(/already enrolled/)
      await expect(moveInquiry(db, owner, id, 'offer')).rejects.toThrow(/already enrolled/)
      // Even the server can't undo or repoint an enrolment, and the same client can't be claimed twice.
      await expect(sql`UPDATE public.inquiries SET stage = 'offer', client_id = null WHERE id = ${id}`).rejects.toThrow(/already enrolled as a client/)
      await expect(sql`UPDATE public.inquiries SET stage = 'enrolled', client_id = ${clientId} WHERE id = ${other}`).rejects.toThrow(/inquiries_client_key/)
      expect(await as(sql, eleni, (tx) => tx`DELETE FROM public.inquiries WHERE id = ${id} RETURNING id`)).toEqual([])
      expect((await sql`SELECT kind FROM public.inquiry_events WHERE inquiry_id = ${id} ORDER BY created_at, kind`).map((e) => e.kind)).toEqual([
        'created', 'assigned', 'stage', 'stage', 'stage', 'first_call_booked', 'stage', 'first_call_outcome', 'note', 'stage', 'converted', 'stage'])
      // The coach keeps seeing the family they were matched with, now as their client.
      expect(await as(sql, coachA, (tx) => tx`SELECT id FROM public.inquiries WHERE id = ${id}`)).toEqual([{ id }])
      expect(await as(sql, coachB, (tx) => tx`SELECT id FROM public.inquiries WHERE id = ${id}`)).toEqual([])

      // A family inquiry brings its contact along as the guardian.
      const familyClient = await convertInquiry(db, owner, other)
      expect(await sql`SELECT name, relationship, email, phone FROM public.client_guardians WHERE client_id = ${familyClient}`).toEqual([{ name: 'Dana Reed', relationship: 'Parent', email: 'second@example.com', phone: '555 0100' }])
      expect(await sql`SELECT email FROM public.coaching_clients WHERE id = ${familyClient}`).toEqual([{ email: null }])
      await sql`UPDATE public.bookings SET status = 'cancelled', cancelled_at = now(), cancelled_by = 'business' WHERE id = ${bookingId}`
    })

    it('validates coach subjects and keeps them editable only by the owner through the API', async () => {
      await expect(sql`UPDATE public.memberships SET specialties = ${sql.array(['ok', ''])} WHERE id = ${coachAMember}`).rejects.toThrow(/1 to 40 characters/)
      await expect(sql`UPDATE public.memberships SET specialties = ${sql.array(['x'.repeat(41)])} WHERE id = ${coachAMember}`).rejects.toThrow(/1 to 40 characters/)
      await expect(sql`UPDATE public.memberships SET max_clients = -1 WHERE id = ${coachAMember}`).rejects.toThrow(/memberships_max_clients/)
      expect(await as(sql, admin, (tx) => tx`UPDATE public.memberships SET max_clients = 3 WHERE id = ${coachAMember} RETURNING id`)).toEqual([])
      expect(await as(sql, coachA, (tx) => tx`UPDATE public.memberships SET specialties = ${sql.array(['Algebra'])} WHERE id = ${coachAMember} RETURNING id`)).toEqual([])
      expect(await as(sql, eleni, (tx) => tx`UPDATE public.memberships SET specialties = ${sql.array(['Algebra', 'SAT Math'])}, max_clients = 8 WHERE id = ${coachAMember} RETURNING max_clients`)).toEqual([{ max_clients: 8 }])
      // Later tests count Willow's team.
      await sql`DELETE FROM public.inquiries WHERE business_id = ${willow} AND client_id IS NULL`
      await sql`UPDATE public.memberships SET status = 'inactive' WHERE id IN (${adminMember}, ${coachAMember}, ${coachBMember})`
    })
  })

  it('holds funded credits for coaching and settles each session outcome once', async () => {
    financeSql ??= postgres(DB_URL!, { max: 1, prepare: false, onnotice: () => {} })
    const db = drizzle(financeSql, { schema })
    const hostUser = await createUser(sql, 'session-host@example.com', 'Session Host')
    const otherUser = await createUser(sql, 'session-other@example.com', 'Other Coach')
    const [host, other] = await sql<{ id: string }[]>`
      INSERT INTO public.memberships (business_id, user_id, role, coaches)
      VALUES (${willow}, ${hostUser}, 'coach', true), (${willow}, ${otherUser}, 'coach', true) RETURNING id`
    const [client] = await as(sql, eleni, (tx) => tx<{ id: string }[]>`
      INSERT INTO public.coaching_clients (business_id, name) VALUES (${willow}, 'Session Client') RETURNING id`)
    const [pkg] = await sql<{ id: string }[]>`
      INSERT INTO public.coaching_packages (business_id, name, kind, term_weeks, credit_units, price_cents, session_formats, cancellation_notice_hours, late_cancellation, updated_at)
      VALUES (${willow}, 'Coaching Sessions', 'fixed', 12, 1200, 120000,
        ${sql.json([{ name: 'Standard', durationMinutes: 60, creditUnits: 100 }])}, 24, 'forfeit', '2026-11-11T12:00:00Z') RETURNING id`
    const actor = { businessId: willow, clientId: client.id, userId: eleni }
    const periodId = await assignClientPackage(db, actor, { id: randomUUID(), packageId: pkg.id, packageVersion: '2026-11-11T12:00:00Z', startsOn: '2026-11-11' })
    const scope = { ...actor, periodId }
    const now = new Date('2026-11-11T12:00:00Z')
    const session = { id: randomUUID(), coachId: host.id, formatIndex: 0, startsAt: new Date('2026-11-12T16:00:00Z'),
      locationType: 'phone' as const, locationDetail: 'Coach calls the client', contact: 'none', noticeHours: null, lateCancellation: null }
    await expect(reserveCoachingSession(db, scope, session, now)).rejects.toThrow(/funded credits/)
    await recordClientPayment(db, actor, { id: randomUUID(), periodId, amountCents: 40000, method: 'check', receivedOn: '2026-11-11', reference: null })
    expect(await reserveCoachingSession(db, scope, session, now)).toEqual({ id: session.id, coveredIds: [session.id], created: true })
    expect(await reserveCoachingSession(db, scope, session, now)).toEqual({ id: session.id, coveredIds: [], created: false })
    await expect(reserveCoachingSession(db, scope, { ...session, id: randomUUID(), coachId: other.id }, now)).rejects.toMatchObject({ cause: { code: '23P01' } })
    expect(await as(sql, hostUser, (tx) => tx`SELECT id FROM public.bookings WHERE id = ${session.id}`)).toEqual([{ id: session.id }])
    expect(await as(sql, otherUser, (tx) => tx`SELECT id FROM public.bookings WHERE id = ${session.id}`)).toEqual([])
    expect(await as(sql, eleni, (tx) => tx`SELECT reserved_units, used_units FROM public.client_credit_balances(${willow}, ${client.id})`)).toEqual([{ reserved_units: 100, used_units: 0 }])
    await expect(finishCoachingSession(db, { ...actor, userId: otherUser }, session.id, { action: 'attend' }, now)).rejects.toThrow(/access to manage/)
    await expect(finishCoachingSession(db, actor, session.id, { action: 'attend' }, now)).rejects.toThrow(/after the session ends/)
    const newStart = new Date('2026-11-12T18:00:00Z')
    await expect(moveCoachingSession(db, { ...actor, userId: otherUser }, session.id, session.startsAt, newStart, now)).rejects.toThrow(/access to manage/)
    await sql`UPDATE public.bookings SET reminder_sent_at = now() WHERE id = ${session.id}`
    const moved = await moveCoachingSession(db, { ...actor, userId: hostUser }, session.id, session.startsAt, newStart, now)
    expect(moved).toMatchObject({ startsAt: newStart, endsAt: new Date('2026-11-12T19:00:00Z'), reminderSentAt: null, creditUnits: 100 })
    await expect(moveCoachingSession(db, actor, session.id, session.startsAt, new Date('2026-11-12T20:00:00Z'), now)).rejects.toThrow(/session changed/)
    expect(await sql`SELECT kind, credit_units FROM public.client_credit_events WHERE booking_id = ${session.id}`).toEqual([{ kind: 'reserved', credit_units: 100 }])
    const afterSession = new Date('2026-11-12T19:01:00Z')
    await finishCoachingSession(db, { ...actor, userId: hostUser }, session.id, { action: 'attend' }, afterSession)
    await expect(finishCoachingSession(db, actor, session.id, { action: 'attend' }, afterSession)).rejects.toThrow(/already has an outcome/)

    const late = { ...session, id: randomUUID(), startsAt: new Date('2026-11-13T16:00:00Z') }
    await reserveCoachingSession(db, scope, late, now)
    const lateTime = new Date('2026-11-13T12:00:00Z')
    await expect(finishCoachingSession(db, actor, late.id, { action: 'cancel', by: 'guest', expectedOutcome: 'released' }, lateTime)).rejects.toThrow(/notice cutoff/)
    const cancelled = await finishCoachingSession(db, actor, late.id, { action: 'cancel', by: 'guest', expectedOutcome: 'forfeited' }, lateTime)
    expect(cancelled.creditCancellationOutcome).toBe('forfeited')
    const departure = { ...session, id: randomUUID(), startsAt: new Date('2026-11-16T16:00:00Z') }
    await reserveCoachingSession(db, scope, departure, now)
    expect((await cancelCoachingForDepartedHost(db, departure.id, host.id, now))?.creditCancellationOutcome).toBe('released')
    expect(await as(sql, eleni, (tx) => tx`SELECT funded_units, reserved_units, used_units, forfeited_units FROM public.client_credit_balances(${willow}, ${client.id})`))
      .toEqual([{ funded_units: 400, reserved_units: 0, used_units: 100, forfeited_units: 100 }])

    const starts = ['2026-11-16T16:00:00Z', '2026-11-23T16:00:00Z', '2026-11-30T16:00:00Z'].map((day) => new Date(day))
    const seriesId = randomUUID()
    await expect(reserveCoachingSeries(db, scope, { ...session, id: seriesId, starts }, now)).rejects.toThrow(/funded credits/)
    await sql`INSERT INTO public.bookings (business_id, host_membership_id, host_user_id, title, starts_at, ends_at, guest_name, guest_email, location_type)
      VALUES (${willow}, ${host.id}, ${hostUser}, 'Existing consultation', ${starts[1]}, '2026-11-23T17:00:00Z', 'Guest', 'guest@example.com', 'phone')`
    await expect(reserveCoachingSeries(db, scope, { ...session, id: seriesId, starts: starts.slice(0, 2) }, now)).rejects.toMatchObject({ cause: { code: '23P01' } })
    expect(await sql`SELECT id FROM public.bookings WHERE coaching_series_id = ${seriesId}`).toEqual([])
    const selected = [starts[0], starts[2]]
    const series = await reserveCoachingSeries(db, scope, { ...session, id: seriesId, starts: selected }, now)
    expect(series.created).toBe(true)
    expect(series.ids).toHaveLength(2)
    expect((await reserveCoachingSeries(db, scope, { ...session, id: seriesId, starts: selected }, now)).created).toBe(false)
    const movedOccurrence = await moveCoachingSession(db, actor, series.ids[0], starts[0], new Date('2026-11-16T17:00:00Z'), now)
    expect(movedOccurrence.coachingSeriesId).toBe(seriesId)
    expect(await sql`SELECT starts_at FROM public.bookings WHERE id = ${series.ids[1]}`).toEqual([{ starts_at: starts[2] }])
    expect(await as(sql, eleni, (tx) => tx`SELECT reserved_units, used_units, forfeited_units FROM public.client_credit_balances(${willow}, ${client.id})`))
      .toEqual([{ reserved_units: 200, used_units: 100, forfeited_units: 100 }])
  })

  it('holds package capacity, keeps details private, and settles advance reservations in order', async () => {
    financeSql ??= postgres(DB_URL!, { max: 1, prepare: false, onnotice: () => {} })
    const db = drizzle(financeSql, { schema })
    const [business] = await as(sql, eleni, (tx) => tx<{ id: string }[]>`
      SELECT public.create_business('Advance Coaching', 'advance-coaching') AS id`)
    const coachUser = await createUser(sql, 'advance-coach@example.com', 'Advance Coach')
    const [coach] = await sql<{ id: string }[]>`
      INSERT INTO memberships (business_id, user_id, role, coaches) VALUES (${business.id}, ${coachUser}, 'coach', true) RETURNING id`
    expect(await as(sql, coachUser, (tx) => tx`UPDATE businesses SET allow_advance_reservations = true WHERE id = ${business.id} RETURNING id`)).toHaveLength(0)
    expect(await as(sql, eleni, (tx) => tx`UPDATE businesses SET allow_advance_reservations = true,
      payment_reminder_hours = 48, unpaid_cancellation_hours = 24 WHERE id = ${business.id} RETURNING id`)).toHaveLength(1)
    await expect(sql`UPDATE businesses SET payment_reminder_hours = 24 WHERE id = ${business.id}`).rejects.toThrow(/businesses_reservation_hours/)

    const [client] = await sql<{ id: string }[]>`INSERT INTO coaching_clients (business_id, name) VALUES (${business.id}, 'Advance Client') RETURNING id`
    const [pkg] = await sql<{ id: string }[]>`
      INSERT INTO coaching_packages (business_id, name, kind, term_weeks, credit_units, price_cents, session_formats, cancellation_notice_hours, late_cancellation, updated_at)
      VALUES (${business.id}, 'Five Sessions', 'fixed', 5, 500, 50000,
        ${sql.json([{ name: 'Standard', durationMinutes: 60, creditUnits: 100 }])}, 24, 'forfeit', '2026-11-11T12:00:00Z') RETURNING id`
    const actor = { businessId: business.id, clientId: client.id, userId: eleni }
    const periodId = await assignClientPackage(db, actor, { id: randomUUID(), packageId: pkg.id, packageVersion: '2026-11-11T12:00:00Z', startsOn: '2026-11-11' })
    const scope = { ...actor, periodId }
    const now = new Date('2026-11-11T12:00:00Z')
    const payment = { id: randomUUID(), periodId, amountCents: 10000, method: 'check' as const, receivedOn: '2026-11-11', reference: null }
    await recordClientPayment(db, actor, payment, now)
    const starts = ['12', '13', '15', '18', '20'].map((day) => new Date(`2026-11-${day}T16:00:00Z`))
    const details = { id: randomUUID(), coachId: coach.id, formatIndex: 0, locationType: 'video_link' as const,
      locationDetail: 'https://example.com/private-meeting', contact: 'none', noticeHours: null, lateCancellation: null }
    await expect(reserveCoachingSeries(db, scope, { ...details, starts: [new Date('2026-11-11T16:00:00Z'), new Date('2026-11-12T10:00:00Z')] }, now))
      .rejects.toThrow(/inside the payment cutoff/)
    const { ids: [first, second, third, fourth, fifth], coveredIds } = await reserveCoachingSeries(db, scope, { ...details, starts: [...starts].reverse() }, now)
    expect(coveredIds).toEqual([first])
    await expect(reserveCoachingSession(db, scope, { ...details, id: randomUUID(), startsAt: new Date('2026-11-21T16:00:00Z') }, now))
      .rejects.toThrow(/package allowance/)
    expect(await as(sql, coachUser, (tx) => tx`SELECT location_detail, credit_covered_at FROM bookings WHERE id = ${second}`))
      .toEqual([{ location_detail: null, credit_covered_at: null }])
    await expect(as(sql, eleni, (tx) => tx`SELECT detail FROM coaching_reservation_locations`)).rejects.toThrow(/permission denied/)
    await expect(finishCoachingSession(db, actor, second, { action: 'attend' }, new Date('2026-11-13T18:00:00Z')))
      .rejects.toThrow(/paid credit coverage/)

    const installment = { ...payment, id: randomUUID() }
    expect(await recordClientPayment(db, actor, installment, now)).toEqual([second])
    expect(await recordClientPayment(db, actor, installment, now)).toEqual([])
    expect(await as(sql, coachUser, (tx) => tx`SELECT location_detail, credit_covered_at FROM bookings WHERE id = ${second}`))
      .toEqual([{ location_detail: details.locationDetail, credit_covered_at: now }])
    expect(await cancelUnpaidReservation(db, second, new Date('2026-11-12T16:00:00Z'))).toBeNull()
    const cancelled = await finishCoachingSession(db, actor, first, { action: 'cancel', by: 'business' }, now)
    expect(cancelled.coveredIds).toEqual([third])
    await finishCoachingSession(db, actor, second, { action: 'attend' }, new Date('2026-11-13T17:01:00Z'))

    const deadline = new Date('2026-11-17T16:00:00Z')
    expect(await cancelUnpaidReservation(db, fourth, new Date(deadline.getTime() - 1))).toBeNull()
    expect(await recordClientPayment(db, actor, { ...payment, id: randomUUID() }, deadline)).toEqual([fifth])
    expect(await cancelUnpaidReservation(db, fourth, deadline)).toMatchObject({ unpaidCancelled: true, creditCancellationOutcome: 'released', status: 'cancelled' })
    expect(await cancelUnpaidReservation(db, fourth, deadline)).toBeNull()
    expect(await sql`SELECT detail FROM coaching_reservation_locations WHERE booking_id = ${fourth}`).toHaveLength(0)
    expect(await as(sql, eleni, (tx) => tx`SELECT funded_units, reserved_units, unpaid_reserved_units, used_units, forfeited_units
      FROM client_credit_balances(${business.id}, ${client.id})`))
      .toEqual([{ funded_units: 300, reserved_units: 200, unpaid_reserved_units: 0, used_units: 100, forfeited_units: 0 }])
  })

  it('lets a guardian book, move and cancel within their switches and the package rules (D-073 slices 2–3)', async () => {
    financeSql ??= postgres(DB_URL!, { max: 1, prepare: false, onnotice: () => {} })
    const db = drizzle(financeSql, { schema })
    const coachUser = await createUser(sql, 'portal-coach@example.com', 'Portal Coach')
    const otherCoachUser = await createUser(sql, 'portal-other@example.com', 'Portal Other')
    const parent = await createUser(sql, 'portal-parent@example.com', 'Portal Parent')
    const [coach, otherCoach] = await sql<{ id: string }[]>`
      INSERT INTO public.memberships (business_id, user_id, role, coaches) VALUES (${willow}, ${coachUser}, 'coach', true), (${willow}, ${otherCoachUser}, 'coach', true) RETURNING id`
    const [client] = await sql<{ id: string }[]>`INSERT INTO public.coaching_clients (business_id, name, coach_membership_id) VALUES (${willow}, 'Portal Student', ${coach.id}) RETURNING id`
    const [guardian] = await sql<{ id: string }[]>`
      INSERT INTO public.client_guardians (business_id, client_id, name, email) VALUES (${willow}, ${client.id}, 'Portal Parent', 'portal-parent@example.com') RETURNING id`
    const [pkg] = await sql<{ id: string }[]>`
      INSERT INTO public.coaching_packages (business_id, name, kind, term_weeks, credit_units, price_cents, session_formats, cancellation_notice_hours, late_cancellation, updated_at)
      VALUES (${willow}, 'Portal Package', 'fixed', 12, 1200, 120000,
        ${sql.json([{ name: 'Standard', durationMinutes: 60, creditUnits: 100 }, { name: 'Long', durationMinutes: 120, creditUnits: 200 }])}, 24, 'forfeit', '2026-11-11T12:00:00Z') RETURNING id`
    const actor = { businessId: willow, clientId: client.id, userId: eleni }
    const periodId = await assignClientPackage(db, actor, { id: randomUUID(), packageId: pkg.id, packageVersion: '2026-11-11T12:00:00Z', startsOn: '2026-11-11' })
    await recordClientPayment(db, actor, { id: randomUUID(), periodId, amountCents: 20000, method: 'check', receivedOn: '2026-11-11', reference: null })
    const [access] = await sql<{ id: string }[]>`
      INSERT INTO public.family_access (business_id, client_id, guardian_id, email, user_id, accepted_at, can_book, can_reschedule)
      VALUES (${willow}, ${client.id}, ${guardian.id}, 'portal-parent@example.com', ${parent}, now(), false, false) RETURNING id`
    const family = { businessId: willow, userId: parent, family: true as const }
    const scope = { ...family, clientId: client.id, periodId }
    const now = new Date('2026-11-11T12:00:00Z')
    const details = { coachId: coach.id, formatIndex: 0, locationType: 'phone' as const, locationDetail: 'Coach calls the family', contact: 'none', noticeHours: null, lateCancellation: null }

    // The switches are off: nothing to book.
    await expect(familyBookingContext(db, family, client.id, now)).rejects.toThrow(/Booking from the portal isn’t turned on/)
    await expect(reserveCoachingSession(db, scope, { ...details, id: randomUUID(), startsAt: new Date('2026-11-14T16:00:00Z') }, now)).rejects.toThrow(/isn’t turned on/)
    await sql`UPDATE public.family_access SET can_book = true WHERE id = ${access.id}`
    expect(await familyBookingContext(db, family, client.id, now)).toEqual({ reason: expect.stringMatching(/coach books the first session/) })

    // The coach books the first session; the family books more like it, from paid credits only.
    const first = { ...details, id: randomUUID(), startsAt: new Date('2026-11-12T16:00:00Z') }
    await reserveCoachingSession(db, { ...actor, periodId }, first, now)
    const context = await familyBookingContext(db, family, client.id, now)
    expect(context).toMatchObject({ coachId: coach.id, locationType: 'phone', locationDetail: 'Coach calls the family', noticeHours: 24, lateCancellation: 'forfeit',
      periods: [{ id: periodId, availableUnits: 100, formats: [{ index: 0, name: 'Standard', durationMinutes: 60, creditUnits: 100 }] }] })
    await expect(reserveCoachingSession(db, scope, { ...details, id: randomUUID(), coachId: otherCoach.id, startsAt: new Date('2026-11-14T16:00:00Z') }, now)).rejects.toThrow(/student’s coach/)
    await expect(reserveCoachingSession(db, scope, { ...details, id: randomUUID(), startsAt: new Date('2026-11-11T20:00:00Z') }, now)).rejects.toThrow(/at least 12 hours/)
    await expect(reserveCoachingSeries(db, scope, { ...details, id: randomUUID(), starts: [new Date('2026-11-14T16:00:00Z'), new Date('2026-11-21T16:00:00Z')] }, now)).rejects.toThrow(/one session at a time/)
    await expect(reserveCoachingSession(db, scope, { ...details, id: randomUUID(), formatIndex: 1, startsAt: new Date('2026-11-14T16:00:00Z') }, now)).rejects.toThrow(/funded credits/)
    const booked = { ...details, id: randomUUID(), startsAt: new Date('2026-11-14T16:00:00Z') }
    expect(await reserveCoachingSession(db, scope, booked, now)).toEqual({ id: booked.id, coveredIds: [booked.id], created: true })
    // The confirmation goes to the guardian who booked, and the session uses the package's rule.
    expect(await sql`SELECT guest_email, credit_notice_hours, credit_late_cancellation, host_membership_id FROM public.bookings WHERE id = ${booked.id}`)
      .toEqual([{ guest_email: 'portal-parent@example.com', credit_notice_hours: 24, credit_late_cancellation: 'forfeit', host_membership_id: coach.id }])
    expect(await familyBookingContext(db, family, client.id, now)).toEqual({ reason: expect.stringMatching(/no paid credits left/) })
    await expect(reserveCoachingSession(db, scope, { ...details, id: randomUUID(), startsAt: new Date('2026-11-15T16:00:00Z') }, now)).rejects.toThrow(/funded credits/)

    // Moving needs its own switch, and closes 24 hours before (the package's notice, longer than 12).
    const newStart = new Date('2026-11-14T18:00:00Z')
    await expect(moveCoachingSession(db, family, booked.id, booked.startsAt, newStart, now)).rejects.toThrow(/Changing sessions from the portal isn’t turned on/)
    await sql`UPDATE public.family_access SET can_reschedule = true WHERE id = ${access.id}`
    const tooLate = new Date('2026-11-13T20:00:00Z')
    expect(familyCanMove({ startsAt: booked.startsAt, creditNoticeHours: 24 }, tooLate)).toBe(false)
    await expect(moveCoachingSession(db, family, booked.id, booked.startsAt, newStart, tooLate)).rejects.toThrow(/too close to the session/)
    await expect(moveCoachingSession(db, family, booked.id, booked.startsAt, new Date('2026-11-11T22:00:00Z'), now)).rejects.toThrow(/at least 12 hours/)
    expect(await moveCoachingSession(db, family, booked.id, booked.startsAt, newStart, now)).toMatchObject({ startsAt: newStart })

    // Families only cancel, as the guest, under the late rule they were shown.
    const late = new Date('2026-11-14T10:00:00Z')
    await expect(finishCoachingSession(db, family, booked.id, { action: 'attend' }, new Date('2026-11-14T19:01:00Z'))).rejects.toThrow()
    await expect(finishCoachingSession(db, family, booked.id, { action: 'cancel', by: 'business' }, late)).rejects.toThrow()
    expect(familyCancellationOutcome({ startsAt: newStart, creditNoticeHours: 24, creditLateCancellation: 'forfeit', creditCoveredAt: now }, late)).toBe('forfeited')
    expect(familyCancellationOutcome({ startsAt: newStart, creditNoticeHours: 24, creditLateCancellation: 'forfeit', creditCoveredAt: now }, now)).toBe('released')
    await expect(finishCoachingSession(db, family, booked.id, { action: 'cancel', by: 'guest', expectedOutcome: 'released' }, late)).rejects.toThrow(/notice cutoff/)
    expect(await finishCoachingSession(db, family, booked.id, { action: 'cancel', by: 'guest', expectedOutcome: 'forfeited' }, late))
      .toMatchObject({ status: 'cancelled', cancelledBy: 'guest', creditCancellationOutcome: 'forfeited' })

    // Once revoked, nothing works; staff still manage the student as before.
    await sql`UPDATE public.family_access SET revoked_at = now() WHERE id = ${access.id}`
    await expect(moveCoachingSession(db, family, first.id, first.startsAt, new Date('2026-11-12T18:00:00Z'), now)).rejects.toThrow(/isn’t turned on/)
    await expect(familyBookingContext(db, family, client.id, now)).rejects.toThrow(/isn’t turned on/)
    expect(await moveCoachingSession(db, actor, first.id, first.startsAt, new Date('2026-11-12T18:00:00Z'), now)).toMatchObject({ startsAt: new Date('2026-11-12T18:00:00Z') })
    await sql`UPDATE public.memberships SET status = 'inactive' WHERE user_id IN (${coachUser}, ${otherCoachUser})` // later tests count Willow's team
  })

  it('validates new businesses', async () => {
    await expect(as(sql, eleni, (tx) => tx`SELECT public.create_business('Dup', 'willow-coaching')`)).rejects.toThrow(/businesses_slug_key/)
    await expect(as(sql, eleni, (tx) => tx`SELECT public.create_business('Bad slug', 'Not OK!')`)).rejects.toThrow(/businesses_slug_format/)
    await expect(as(sql, eleni, (tx) => tx`SELECT public.create_business('Somewhere', 'somewhere', 'Mars/Olympus')`)).rejects.toThrow(/Unknown time zone/)
  })

  describe('stripe connect', () => {
    let admin: string
    let coach: string

    beforeAll(async () => {
      admin = await createUser(sql, 'ada@example.com', 'Ada Admin')
      coach = await createUser(sql, 'cole@example.com', 'Cole Coach')
      await sql`INSERT INTO public.memberships (business_id, user_id, role, coaches) VALUES (${willow}, ${admin}, 'admin', false), (${willow}, ${coach}, 'coach', true)`
      // The server writes these rows with its own connection (no RLS), like onboarding and webhooks do.
      await sql`INSERT INTO public.stripe_accounts (business_id, stripe_account_id, livemode) VALUES (${willow}, 'acct_willow', false)`
      await sql`INSERT INTO public.stripe_events (id, type, account, livemode, stripe_created_at) VALUES ('evt_1', 'account.updated', 'acct_willow', false, now())`
    })

    it('shows the connected account to owners and administrators only', async () => {
      const read = (user: string) => as(sql, user, (tx) => tx`SELECT stripe_account_id FROM public.stripe_accounts`)
      expect(await read(eleni)).toEqual([{ stripe_account_id: 'acct_willow' }])
      expect(await read(admin)).toEqual([{ stripe_account_id: 'acct_willow' }])
      expect(await read(coach)).toHaveLength(0)
      expect(await read(outsider)).toHaveLength(0)
      expect(await as(sql, null, (tx) => tx`SELECT 1 FROM public.stripe_accounts`)).toHaveLength(0)
    })

    it("never lets a signed-in user write the account, even the owner", async () => {
      await expect(as(sql, eleni, (tx) => tx`UPDATE public.stripe_accounts SET stripe_account_id = 'acct_attacker' WHERE business_id = ${willow}`)).rejects.toThrow(/permission denied/)
      await expect(as(sql, outsider, (tx) => tx`INSERT INTO public.stripe_accounts (business_id, stripe_account_id, livemode) VALUES (${willow}, 'acct_x', false)`)).rejects.toThrow(/permission denied/)
      await expect(as(sql, eleni, (tx) => tx`DELETE FROM public.stripe_accounts WHERE business_id = ${willow}`)).rejects.toThrow(/permission denied/)
    })

    it('keeps the event log out of the API entirely', async () => {
      await expect(as(sql, eleni, (tx) => tx`SELECT id FROM public.stripe_events`)).rejects.toThrow(/permission denied/)
      await expect(as(sql, null, (tx) => tx`SELECT id FROM public.stripe_events`)).rejects.toThrow(/permission denied/)
    })

    it('records each Stripe event only once', async () => {
      const again = await sql`INSERT INTO public.stripe_events (id, type, livemode, stripe_created_at) VALUES ('evt_1', 'account.updated', false, now()) ON CONFLICT DO NOTHING RETURNING id`
      expect(again).toHaveLength(0)
    })

    it('allows one Stripe account per business and one business per Stripe account', async () => {
      await expect(sql`INSERT INTO public.stripe_accounts (business_id, stripe_account_id, livemode) VALUES (${willow}, 'acct_other', false)`).rejects.toThrow(/stripe_accounts_pkey/)
      const [{ id: other }] = await sql<{ id: string }[]>`SELECT id FROM public.businesses WHERE slug = 'other-coaching'`
      await expect(sql`INSERT INTO public.stripe_accounts (business_id, stripe_account_id, livemode) VALUES (${other}, 'acct_willow', false)`).rejects.toThrow(/stripe_accounts_stripe_account_id_key/)
    })

    describe('availability', () => {
      const hours = [{ day: 1, start: 540, end: 1020 }]
      const membershipOf = async (user: string, business = willow) => (await sql<{ id: string }[]>`SELECT id FROM public.memberships WHERE user_id = ${user} AND business_id = ${business}`)[0].id

      it("keeps a person's hours and time off private to them (D-057)", async () => {
        await as(sql, coach, (tx) => tx`INSERT INTO public.availability_schedules (user_id, timezone, weekly_hours) VALUES (${coach}, 'America/Chicago', ${tx.json(hours)})`)
        await as(sql, coach, (tx) => tx`INSERT INTO public.availability_time_off (user_id, starts_at, ends_at, note) VALUES (${coach}, '2026-12-24', '2026-12-27', 'Family trip')`)
        expect(await as(sql, coach, (tx) => tx`SELECT timezone FROM public.availability_schedules`)).toEqual([{ timezone: 'America/Chicago' }])
        // Not even the owner of a business they work for can read or change them: businesses only learn "busy".
        expect(await as(sql, eleni, (tx) => tx`SELECT 1 FROM public.availability_schedules WHERE user_id = ${coach}`)).toHaveLength(0)
        expect(await as(sql, eleni, (tx) => tx`SELECT 1 FROM public.availability_time_off WHERE user_id = ${coach}`)).toHaveLength(0)
        expect(await as(sql, eleni, (tx) => tx`UPDATE public.availability_schedules SET timezone = 'America/Denver' WHERE user_id = ${coach} RETURNING 1`)).toHaveLength(0)
        await expect(as(sql, coach, (tx) => tx`INSERT INTO public.availability_schedules (user_id, timezone) VALUES (${eleni}, 'America/Chicago')`)).rejects.toThrow(/row-level security/)
        await expect(as(sql, outsider, (tx) => tx`INSERT INTO public.availability_time_off (user_id, starts_at, ends_at) VALUES (${coach}, now(), now() + interval '1 hour')`)).rejects.toThrow(/row-level security/)
        expect(await as(sql, null, (tx) => tx`SELECT 1 FROM public.availability_schedules`)).toHaveLength(0)
      })

      it('lets only the person set what one business is offered; managers can see it (D-058)', async () => {
        const coachs = await membershipOf(coach)
        const owners = await membershipOf(eleni)
        await as(sql, coach, (tx) => tx`INSERT INTO public.membership_availability (membership_id, business_id, offered_hours) VALUES (${coachs}, ${willow}, ${tx.json(hours)})`)
        // Owners and administrators can read it but not change it.
        expect(await as(sql, eleni, (tx) => tx`SELECT offered_hours FROM public.membership_availability WHERE membership_id = ${coachs}`)).toHaveLength(1)
        expect(await as(sql, admin, (tx) => tx`UPDATE public.membership_availability SET destination_calendar_id = 'work' WHERE membership_id = ${coachs} RETURNING 1`)).toHaveLength(0)
        expect(await as(sql, eleni, (tx) => tx`DELETE FROM public.membership_availability WHERE membership_id = ${coachs} RETURNING 1`)).toHaveLength(0)
        expect(await as(sql, coach, (tx) => tx`UPDATE public.membership_availability SET destination_calendar_id = 'work' WHERE membership_id = ${coachs} RETURNING destination_calendar_id`)).toEqual([{ destination_calendar_id: 'work' }])
        await expect(as(sql, coach, (tx) => tx`INSERT INTO public.membership_availability (membership_id, business_id) VALUES (${owners}, ${willow})`)).rejects.toThrow(/row-level security/)
        expect(await as(sql, outsider, (tx) => tx`SELECT 1 FROM public.membership_availability`)).toHaveLength(0)
        const [{ id: other }] = await sql<{ id: string }[]>`SELECT id FROM public.businesses WHERE slug = 'other-coaching'`
        await expect(as(sql, coach, (tx) => tx`INSERT INTO public.membership_availability (membership_id, business_id) VALUES (${coachs}, ${other})`)).rejects.toThrow(/row-level security|duplicate key/)
        await expect(sql`UPDATE public.membership_availability SET offered_hours = '{"day":1}'::jsonb WHERE membership_id = ${coachs}`).rejects.toThrow(/membership_availability_offered_array/)
      })

      it('shows a person only their own Google connection, never the token, and lets nobody write it', async () => {
        // The server writes these after its own checks, like the OAuth callback does.
        await sql`INSERT INTO public.google_calendar_connections (user_id, google_email, google_sub, scopes) VALUES (${coach}, 'cole@gmail.com', '123', '{openid}')`
        await sql`INSERT INTO public.google_calendar_tokens (user_id, refresh_token_ciphertext) VALUES (${coach}, 'v1.x.y.z')`
        expect(await as(sql, coach, (tx) => tx`SELECT google_email FROM public.google_calendar_connections`)).toEqual([{ google_email: 'cole@gmail.com' }])
        expect(await as(sql, eleni, (tx) => tx`SELECT 1 FROM public.google_calendar_connections`)).toHaveLength(0)
        await expect(as(sql, coach, (tx) => tx`SELECT refresh_token_ciphertext FROM public.google_calendar_tokens`)).rejects.toThrow(/permission denied/)
        await expect(as(sql, coach, (tx) => tx`UPDATE public.google_calendar_connections SET destination_calendar_id = 'x'`)).rejects.toThrow(/permission denied/)
        await expect(sql`UPDATE public.google_calendar_connections SET status = 'broken' WHERE user_id = ${coach}`).rejects.toThrow(/google_calendar_connections_status/)
        // Removing the connection removes its token.
        await sql`DELETE FROM public.google_calendar_connections WHERE user_id = ${coach}`
        expect(await sql`SELECT 1 FROM public.google_calendar_tokens WHERE user_id = ${coach}`).toHaveLength(0)
      })

      it('shows a person only their own Zoom connection, never the tokens, and lets nobody write it (D-038)', async () => {
        await sql`INSERT INTO public.zoom_connections (user_id, zoom_user_id, zoom_email) VALUES (${coach}, 'zu1', 'cole@zoom.example')`
        await sql`INSERT INTO public.zoom_tokens (user_id, refresh_token_ciphertext) VALUES (${coach}, 'v1.x.y.z')`
        expect(await as(sql, coach, (tx) => tx`SELECT zoom_email FROM public.zoom_connections`)).toEqual([{ zoom_email: 'cole@zoom.example' }])
        expect(await as(sql, eleni, (tx) => tx`SELECT 1 FROM public.zoom_connections`)).toHaveLength(0)
        await expect(as(sql, null, (tx) => tx`SELECT 1 FROM public.zoom_connections`)).rejects.toThrow(/permission denied/)
        await expect(as(sql, coach, (tx) => tx`SELECT refresh_token_ciphertext FROM public.zoom_tokens`)).rejects.toThrow(/permission denied/)
        await expect(as(sql, coach, (tx) => tx`UPDATE public.zoom_connections SET zoom_email = 'x'`)).rejects.toThrow(/permission denied/)
        await expect(as(sql, coach, (tx) => tx`INSERT INTO public.zoom_connections (user_id, zoom_user_id, zoom_email) VALUES (${eleni}, 'zu2', 'e@x')`)).rejects.toThrow(/permission denied/)
        await expect(sql`UPDATE public.zoom_connections SET status = 'broken' WHERE user_id = ${coach}`).rejects.toThrow(/zoom_connections_status/)
        await sql`DELETE FROM public.zoom_connections WHERE user_id = ${coach}`
        expect(await sql`SELECT 1 FROM public.zoom_tokens WHERE user_id = ${coach}`).toHaveLength(0)
      })

      it('lets a coach run their own booking pages, and owners any, but not other coaches', async () => {
        const coachs = await membershipOf(coach)
        const owners = await membershipOf(eleni)
        const [{ id: pageId }] = await as(sql, coach, (tx) => tx<{ id: string }[]>`INSERT INTO public.booking_pages (business_id, host_membership_id, slug, title, duration_minutes) VALUES (${willow}, ${coachs}, 'intro', 'Intro call', 30) RETURNING id`)
        await expect(as(sql, coach, (tx) => tx`INSERT INTO public.booking_pages (business_id, host_membership_id, slug, title, duration_minutes) VALUES (${willow}, ${owners}, 'sneaky', 'Owner page', 30)`)).rejects.toThrow(/row-level security/)
        expect(await as(sql, eleni, (tx) => tx`UPDATE public.booking_pages SET title = 'Intro chat' WHERE id = ${pageId} RETURNING title`)).toEqual([{ title: 'Intro chat' }])
        expect(await as(sql, outsider, (tx) => tx`SELECT 1 FROM public.booking_pages`)).toHaveLength(0)
        await expect(sql`INSERT INTO public.booking_pages (business_id, host_membership_id, slug, title, duration_minutes) VALUES (${willow}, ${coachs}, 'intro', 'Dup', 30)`).rejects.toThrow(/booking_pages_business_slug_key/)
        await expect(sql`INSERT INTO public.booking_pages (business_id, host_membership_id, slug, title, duration_minutes) VALUES (${willow}, ${coachs}, 'long', 'Too long', 999)`).rejects.toThrow(/booking_pages_duration/)
      })

      it('lets owners and administrators share a page between coaches, and keeps each coach in the business (D-061)', async () => {
        const coachs = await membershipOf(coach)
        const owners = await membershipOf(eleni)
        await expect(as(sql, coach, (tx) => tx`INSERT INTO public.booking_pages (business_id, host_membership_id, slug, title, duration_minutes) VALUES (${willow}, NULL, 'team-coach', 'Any coach', 30)`)).rejects.toThrow(/row-level security/)
        const [{ id: shared }] = await as(sql, eleni, (tx) => tx<{ id: string }[]>`INSERT INTO public.booking_pages (business_id, host_membership_id, slug, title, duration_minutes) VALUES (${willow}, NULL, 'any-coach', 'Any coach', 30) RETURNING id`)
        await as(sql, eleni, (tx) => tx`INSERT INTO public.booking_page_hosts (booking_page_id, membership_id, business_id) VALUES (${shared}, ${coachs}, ${willow}), (${shared}, ${owners}, ${willow})`)
        expect(await as(sql, coach, (tx) => tx`SELECT membership_id FROM public.booking_page_hosts WHERE booking_page_id = ${shared}`)).toHaveLength(2)
        expect(await as(sql, outsider, (tx) => tx`SELECT 1 FROM public.booking_page_hosts`)).toHaveLength(0)
        // Coaches can't change who's on a shared page, or the page itself.
        await expect(as(sql, coach, (tx) => tx`INSERT INTO public.booking_page_hosts (booking_page_id, membership_id, business_id) VALUES (${shared}, ${coachs}, ${willow})`)).rejects.toThrow(/row-level security/)
        expect(await as(sql, coach, (tx) => tx`DELETE FROM public.booking_page_hosts WHERE booking_page_id = ${shared} RETURNING 1`)).toHaveLength(0)
        expect(await as(sql, coach, (tx) => tx`UPDATE public.booking_pages SET title = 'Mine now' WHERE id = ${shared} RETURNING 1`)).toHaveLength(0)
        // Someone from another business can never be put on this page, whoever writes the row.
        const [{ id: elsewhere }] = await sql`INSERT INTO public.businesses (name, slug) VALUES ('Elsewhere', 'elsewhere-d061') RETURNING id`
        const [{ id: theirs }] = await sql`INSERT INTO public.memberships (business_id, user_id, role, coaches) VALUES (${elsewhere}, ${outsider}, 'coach', true) RETURNING id`
        await expect(sql`INSERT INTO public.booking_page_hosts (booking_page_id, membership_id, business_id) VALUES (${shared}, ${theirs}, ${willow})`).rejects.toThrow(/booking_page_hosts_membership_business_fk/)
        await expect(sql`INSERT INTO public.booking_page_hosts (booking_page_id, membership_id, business_id) VALUES (${shared}, ${theirs}, ${elsewhere})`).rejects.toThrow(/booking_page_hosts_page_business_fk/)
        // Owners can turn it back into a one-coach page.
        expect(await as(sql, eleni, (tx) => tx`UPDATE public.booking_pages SET host_membership_id = ${coachs} WHERE id = ${shared} RETURNING 1`)).toHaveLength(1)
        await sql`DELETE FROM public.booking_pages WHERE id = ${shared}`
      })

      it('never double-books a host, and keeps bookings read-only to signed-in users', async () => {
        const coachs = await membershipOf(coach)
        const book = (start: string, end: string, status = 'confirmed') =>
          sql`INSERT INTO public.bookings (business_id, host_membership_id, host_user_id, title, starts_at, ends_at, guest_name, guest_email, location_type, status) VALUES (${willow}, ${coachs}, ${coach}, 'Intro', ${start}, ${end}, 'Guest', 'g@example.com', 'video_link', ${status}) RETURNING id`
        const [first] = await book('2026-12-01T15:00Z', '2026-12-01T15:30Z')
        await expect(book('2026-12-01T15:15Z', '2026-12-01T15:45Z')).rejects.toThrow(/bookings_no_overlap/)
        // Back-to-back is fine, and so is overlapping a cancelled booking.
        await book('2026-12-01T15:30Z', '2026-12-01T16:00Z')
        await book('2026-12-01T15:00Z', '2026-12-01T15:30Z', 'cancelled')
        await sql`UPDATE public.bookings SET status = 'cancelled' WHERE id = ${first.id}`
        await book('2026-12-01T15:00Z', '2026-12-01T15:30Z')

        // A time held for a guest who is paying blocks others; once the hold expires, it doesn't.
        const [held] = await book('2026-12-02T15:00Z', '2026-12-02T15:30Z', 'pending_payment')
        await expect(book('2026-12-02T15:00Z', '2026-12-02T15:30Z')).rejects.toThrow(/bookings_no_overlap/)
        await sql`UPDATE public.bookings SET status = 'expired' WHERE id = ${held.id}`
        await book('2026-12-02T15:00Z', '2026-12-02T15:30Z')
        await expect(sql`UPDATE public.bookings SET status = 'maybe' WHERE id = ${held.id}`).rejects.toThrow(/bookings_status/)

        expect((await as(sql, admin, (tx) => tx`SELECT id FROM public.bookings`)).length).toBeGreaterThan(0)
        expect(await as(sql, outsider, (tx) => tx`SELECT id FROM public.bookings`)).toHaveLength(0)
        await expect(as(sql, eleni, (tx) => tx`UPDATE public.bookings SET guest_name = 'x'`)).rejects.toThrow(/permission denied/)
        await expect(as(sql, null, (tx) => tx`INSERT INTO public.bookings (business_id, host_membership_id, host_user_id, title, starts_at, ends_at, guest_name, guest_email, location_type) VALUES (${willow}, ${coachs}, ${coach}, 'x', now(), now() + interval '1 hour', 'x', 'x@x.co', 'phone')`)).rejects.toThrow(/permission denied/)
      })

      it('never double-books a person across the businesses they work for (D-057)', async () => {
        // Cole coaches for Willow and now also for Other Coaching.
        const [{ id: other }] = await sql<{ id: string }[]>`SELECT id FROM public.businesses WHERE slug = 'other-coaching'`
        await sql`INSERT INTO public.memberships (business_id, user_id, role, coaches) VALUES (${other}, ${coach}, 'coach', true)`
        const atWillow = await membershipOf(coach)
        const atOther = await membershipOf(coach, other)
        const book = (business: string, membership: string, host: string, start: string, end: string) =>
          sql`INSERT INTO public.bookings (business_id, host_membership_id, host_user_id, title, starts_at, ends_at, guest_name, guest_email, location_type) VALUES (${business}, ${membership}, ${host}, 'Call', ${start}, ${end}, 'Guest', 'g@example.com', 'phone')`
        await book(willow, atWillow, coach, '2026-12-03T18:00Z', '2026-12-03T19:00Z')
        await expect(book(other, atOther, coach, '2026-12-03T18:30Z', '2026-12-03T19:30Z')).rejects.toThrow(/bookings_no_overlap/)
        // Someone else in the other business can take that time.
        const owner = await membershipOf(outsider, other)
        await book(other, owner, outsider, '2026-12-03T18:30Z', '2026-12-03T19:30Z')
        // Each business still sees only its own bookings.
        expect(await as(sql, outsider, (tx) => tx`SELECT business_id FROM public.bookings WHERE host_user_id = ${coach}`)).toHaveLength(0)
      })

      it('rejects malformed data', async () => {
        await expect(sql`UPDATE public.availability_schedules SET weekly_hours = '{"day":1}'::jsonb WHERE user_id = ${coach}`).rejects.toThrow(/availability_schedules_weekly_hours_array/)
        await expect(sql`INSERT INTO public.availability_time_off (user_id, starts_at, ends_at) VALUES (${coach}, '2026-12-27', '2026-12-24')`).rejects.toThrow(/availability_time_off_order/)
      })
    })
  })
  describe('team invitations (D-060)', () => {
    let priya: string
    let sam: string
    let db: ReturnType<typeof drizzle<typeof schema>>
    const owner = () => ({ id: eleni, name: 'Eleni Morgan', email: 'eleni@example.com' })
    const invite = (email: string, role: 'coach' | 'admin' = 'coach') =>
      sendInvitation({ businessId: willow, businessName: 'Willow Coaching', inviter: owner(), email, role, coaches: false, title: null }, db)
    const tokenOf = (r: Awaited<ReturnType<typeof invite>>) => {
      if ('error' in r) throw new Error(r.error)
      return r.url.split('/join/')[1]
    }

    let client: postgres.Sql
    beforeAll(async () => {
      // Its own connection: drizzle changes a client's JSON handling, which the raw queries here rely on.
      client = postgres(DB_URL!, { max: 1, onnotice: () => {} })
      db = drizzle(client, { schema })
      priya = await createUser(sql, 'priya@example.com', 'Priya Shah')
      sam = await createUser(sql, 'sam@example.com', 'Sam Lee')
      await sql`INSERT INTO public.licenses (business_id, product, seats, source, livemode) VALUES (${willow}, 'team', 50, 'complimentary', false)`
    })
    afterAll(async () => {
      await sql`DELETE FROM public.licenses WHERE business_id = ${willow}`
      await client?.end()
    })

    it('stores only a hash of the link, and shows invitations to owners only', async () => {
      const token = tokenOf(await invite('Priya@Example.com'))
      const [row] = await sql`SELECT email, token_hash, role, coaches FROM public.invitations WHERE business_id = ${willow}`
      expect(row).toMatchObject({ email: 'priya@example.com', token_hash: hashToken(token), role: 'coach', coaches: true })
      expect(JSON.stringify(row)).not.toContain(token)
      expect(await as(sql, eleni, (tx) => tx`SELECT id FROM public.invitations`)).toHaveLength(1)
      expect(await as(sql, outsider, (tx) => tx`SELECT id FROM public.invitations`)).toHaveLength(0)
      expect(await as(sql, priya, (tx) => tx`SELECT id FROM public.invitations`)).toHaveLength(0)
      await expect(as(sql, eleni, (tx) => tx`INSERT INTO public.invitations (business_id, email, role, token_hash, expires_at) VALUES (${willow}, 'x@example.com', 'coach', 'h', now() + interval '1 day')`)).rejects.toThrow(/permission denied/)
      await expect(as(sql, priya, (tx) => tx`UPDATE public.invitations SET accepted_at = now()`)).rejects.toThrow(/permission denied/)
      await expect(as(sql, null, (tx) => tx`SELECT id FROM public.invitations`)).rejects.toThrow(/permission denied/)
    })

    it('lets only the invited email join, once', async () => {
      const old = tokenOf(await invite('priya@example.com'))
      const token = tokenOf(await invite('priya@example.com'))
      // Inviting again replaces the earlier link.
      expect(await acceptInvitation({ token: old }, { id: priya, email: 'priya@example.com', emailConfirmed: true }, db)).toEqual({ ok: false, reason: 'gone' })
      expect((await findInvitation(token, db))?.state).toBe('open')
      expect(await acceptInvitation({ token }, { id: sam, email: 'sam@example.com', emailConfirmed: true }, db)).toEqual({ ok: false, reason: 'wrong-email' })
      expect(await acceptInvitation({ token }, { id: priya, email: 'priya@example.com', emailConfirmed: false }, db)).toEqual({ ok: false, reason: 'unverified' })
      expect(await acceptInvitation({ token }, { id: priya, email: 'PRIYA@example.com', emailConfirmed: true }, db)).toEqual({ ok: true, businessId: willow, alreadyMember: false })
      expect(await acceptInvitation({ token }, { id: priya, email: 'priya@example.com', emailConfirmed: true }, db)).toEqual({ ok: false, reason: 'used' })
      expect((await findInvitation(token, db))?.state).toBe('accepted')
      const [m] = await sql`SELECT role, status, coaches, financial FROM public.memberships WHERE business_id = ${willow} AND user_id = ${priya}`
      expect(m).toEqual({ role: 'coach', status: 'active', coaches: true, financial: false })
      // Now a member, so inviting again is refused.
      expect(await invite('priya@example.com')).toEqual({ error: 'That person is already on your team.' })
    })

    it('refuses expired links, and brings back someone who left with the invited role', async () => {
      const first = tokenOf(await invite('sam@example.com', 'admin'))
      await sql`UPDATE public.invitations SET expires_at = now() - interval '1 minute' WHERE token_hash = ${hashToken(first)}`
      expect(await acceptInvitation({ token: first }, { id: sam, email: 'sam@example.com', emailConfirmed: true }, db)).toEqual({ ok: false, reason: 'expired' })
      expect((await findInvitation(first, db))?.state).toBe('expired')

      await sql`INSERT INTO public.memberships (business_id, user_id, role, status, coaches, financial) VALUES (${willow}, ${sam}, 'admin', 'inactive', false, true)`
      const [{ id }] = await sql`SELECT id FROM public.invitations WHERE token_hash = ${hashToken(tokenOf(await invite('sam@example.com', 'coach')))}`
      // From onboarding: accepted by id, which only matches the signed-in person's own email.
      expect(await acceptInvitation({ id }, { id: priya, email: 'priya@example.com', emailConfirmed: true }, db)).toEqual({ ok: false, reason: 'gone' })
      expect((await acceptInvitation({ id }, { id: sam, email: 'sam@example.com', emailConfirmed: true }, db)).ok).toBe(true)
      const [m] = await sql`SELECT role, status, financial FROM public.memberships WHERE business_id = ${willow} AND user_id = ${sam}`
      expect(m).toEqual({ role: 'coach', status: 'active', financial: false })
    })

    it('never invites an owner, and rejects junk links', async () => {
      await expect(sql`INSERT INTO public.invitations (business_id, email, role, token_hash, expires_at) VALUES (${willow}, 'boss@example.com', 'owner', 'h2', now() + interval '1 day')`).rejects.toThrow(/invitations_not_owner/)
      await expect(sql`INSERT INTO public.invitations (business_id, email, role, token_hash, expires_at) VALUES (${willow}, 'Boss@Example.com', 'coach', 'h3', now() + interval '1 day')`).rejects.toThrow(/invitations_email_lower/)
      expect(await findInvitation('not-a-token', db)).toBeNull()
      expect(await findInvitation('A'.repeat(43), db)).toBeNull()
    })
  })
})
