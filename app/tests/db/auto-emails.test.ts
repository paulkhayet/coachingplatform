import postgres from 'postgres'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { adminDb } from '@/db/server'
import type { AutoEmail } from '@/lib/booking/auto-emails'
import type { EmailMessage } from '@/lib/booking/emails'
import { resumeEmails, sendAutoEmails, sendDueReminders, setNoShow, stopEmails, stopLink } from '@/lib/booking/server'
import { DB_URL, as, createUser, resetDatabase } from './helpers'

const outside = vi.hoisted(() => {
  process.env.GOOGLE_TOKEN_ENCRYPTION_KEY = 'A'.repeat(43) + '='
  return { deliverEmail: vi.fn(async (..._args: unknown[]) => 'sent') }
})
vi.mock('@/lib/email/server', () => ({ isEmailConfigured: true, sendEmail: vi.fn(async () => true), deliverEmail: outside.deliverEmail }))

// Emails an event type sends by itself (D-158).
describe.skipIf(!DB_URL)('automatic emails (D-158)', () => {
  let sql: postgres.Sql
  let ann: { user: string; account: string; page: string; host: string }
  const at = (time: string) => new Date(`2031-06-${time}:00Z`)
  const since = at('01T00:00').getTime()
  const email = (on: AutoEmail['on'], minutes: number, more: Partial<AutoEmail> = {}): AutoEmail => ({ id: `${on}-${minutes}`.replace('_', ''), on, minutes, subject: `${on} {name}`, body: 'About {event} with {host}.', again: false, since, ...more })
  const has = (...emails: AutoEmail[]) => as(sql, ann.user, (tx) => tx`UPDATE public.booking_pages SET emails = ${sql.json(emails as never)} WHERE id = ${ann.page}`)
  const book = async (start: string, more: Record<string, unknown> = {}) => (await sql`INSERT INTO public.bookings ${sql({ business_id: ann.account, booking_page_id: ann.page, host_membership_id: ann.host, host_user_id: ann.user, title: 'Chat', starts_at: at(start), ends_at: new Date(at(start).getTime() + 30 * 60_000), guest_name: 'Gus Hill', guest_email: 'Gus@example.com', location_type: 'phone', created_at: at('02T08:00'), ...more })} RETURNING id`)[0].id as string
  const run = async (time: string) => {
    outside.deliverEmail.mockClear()
    await sendAutoEmails(at(time))
    return outside.deliverEmail.mock.calls.map(([to, message]) => `${(message as EmailMessage).subject} > ${to}`)
  }
  const last = () => outside.deliverEmail.mock.calls.at(-1)![1] as EmailMessage

  beforeAll(async () => {
    process.env.DATABASE_URL = DB_URL!
    sql = postgres(DB_URL!, { max: 1, onnotice: () => {} })
    await resetDatabase(sql)
  })
  beforeEach(async () => {
    await sql`DELETE FROM public.businesses`
    await sql`DELETE FROM auth.users`
    outside.deliverEmail.mockReset().mockResolvedValue('sent')
    const user = await createUser(sql, 'ann@example.com', 'Ann Ray')
    const account = await as(sql, user, async (tx) => (await tx<{ id: string }[]>`SELECT public.create_personal_account('Ann Ray', 'ann-ray', 'UTC') AS id`)[0].id)
    await sql`INSERT INTO public.licenses (business_id, product, source, livemode, seats, status) VALUES (${account}, 'pro', 'complimentary', false, 1, 'active')`
    const [page] = await sql`UPDATE public.booking_pages SET active = true, slug = 'chat' WHERE business_id = ${account} RETURNING id, host_membership_id`
    ann = { user, account, page: page.id, host: page.host_membership_id }
  })
  afterAll(async () => {
    await (adminDb() as unknown as { $client: postgres.Sql }).$client.end()
    await sql?.end()
  })

  it('invites a guest who didn’t show up to book again, by itself and once', async () => {
    await has(email('no_show', 30, { again: true }), email('after', 60))
    const id = await book('03T10:00')
    expect(await setNoShow(id, true, at('03T09:00'))).toBe(false)
    expect(await run('03T10:20')).toEqual([])
    expect(await setNoShow(id, true, at('03T10:20'))).toBe(true)
    expect(await run('03T10:45')).toEqual([])
    expect(await run('03T10:50')).toEqual(['no_show Gus > Gus@example.com'])
    expect(last().text).toContain('Book again: http')
    expect(last().text).toContain('/ann-ray/chat')
    expect(last().text).toContain('Stop these emails: http')
    expect(last().headers).toMatchObject({ 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' })
    // Not again, and no thank-you for a meeting they missed.
    expect(await run('03T11:05')).toEqual([])
    expect(await run('03T12:00')).toEqual([])
    // Marking it again doesn't send another.
    await setNoShow(id, false, at('03T12:00'))
    await setNoShow(id, true, at('03T12:00'))
    expect(await run('03T13:00')).toEqual([])
  })

  it('sends each at its moment', async () => {
    await has(email('booked', 0), email('before', 120), email('after', 60), email('cancelled', 1440))
    const id = await book('03T10:00', { created_at: at('02T08:00') })
    expect(await run('02T08:05')).toEqual(['booked Gus > Gus@example.com'])
    expect(last().text).toContain('When: ')
    expect(last().text).not.toContain('Stop these emails')
    expect(await run('03T07:55')).toEqual([])
    expect(await run('03T08:01')).toEqual(['before Gus > Gus@example.com'])
    // Moved to another day, so there's a new two hours before.
    await sql`UPDATE public.bookings SET starts_at = ${at('04T10:00')}, ends_at = ${at('04T10:30')} WHERE id = ${id}`
    expect(await run('03T12:00')).toEqual([])
    expect(await run('04T08:10')).toEqual(['before Gus > Gus@example.com'])
    expect(await run('04T11:29')).toEqual([])
    expect(await run('04T11:30')).toEqual(['after Gus > Gus@example.com'])
    expect(last().text).toContain('About Chat with Ann Ray.')
    expect(last().text).not.toContain('When: ')

    const off = await book('08T10:00', { status: 'cancelled', cancelled_at: at('05T09:00'), cancelled_by: 'guest', guest_email: 'cy@example.com', guest_name: 'Cy' })
    expect(await run('06T08:59')).toEqual([])
    expect(await run('06T09:10')).toEqual(['cancelled Cy > cy@example.com'])
    expect(await sql`SELECT key FROM public.booking_emails WHERE booking_id = ${off}`).toHaveLength(1)
  })

  it('doesn’t write about what happened before it was turned on, or long ago', async () => {
    await book('03T10:00')
    await has(email('after', 1440, { since: at('03T11:00').getTime() }))
    expect(await run('04T10:45')).toEqual([])
    await has(email('after', 60))
    expect(await run('06T10:45')).toEqual([])
    await has(email('booked', 0, { since: at('02T09:00').getTime() }))
    expect(await run('02T09:10')).toEqual([])
  })

  it('leaves out requests that were never accepted, plans that ended and people who have booked again', async () => {
    await has(email('cancelled', 0), email('after', 0, { again: true }))
    await book('09T10:00', { status: 'cancelled', cancelled_at: at('03T09:00'), cancelled_by: 'business', needs_approval: true })
    expect(await run('03T09:10')).toEqual([])
    await book('03T10:00')
    const next = await book('09T12:00', { guest_email: 'gus@example.com' })
    expect(await run('03T10:40')).toEqual([])
    await sql`DELETE FROM public.bookings WHERE id = ${next}`
    await sql`UPDATE public.licenses SET status = 'refunded', refunded_at = now()`
    expect(await run('03T10:45')).toEqual([])
    await sql`UPDATE public.licenses SET status = 'active', refunded_at = null`
    expect(await run('03T10:50')).toEqual(['after Gus > Gus@example.com'])
  })

  it('stops for a guest who asks, but not what’s about a booking they have', async () => {
    await has(email('after', 0), email('before', 60))
    await book('03T10:00')
    await run('03T10:40')
    const token = last().text.match(/\/s\/(\S+)/)![1]
    expect(await stopLink(token)).toMatchObject({ email: 'gus@example.com', stopped: false, business: { name: 'Ann Ray' } })
    expect(await stopEmails('nonsense')).toBe(false)
    expect(await stopEmails(token)).toBe(true)
    expect(await stopEmails(token)).toBe(true)
    expect((await stopLink(token))!.stopped).toBe(true)
    await book('04T10:00')
    expect(await run('04T09:10')).toEqual(['before Gus > Gus@example.com'])
    expect(await run('04T10:40')).toEqual([])
    await resumeEmails(token)
    expect(await run('04T10:45')).toEqual(['after Gus > Gus@example.com'])
  })

  it('sends one that failed again later, and never twice when two runs meet', async () => {
    await has(email('after', 0))
    await book('03T10:00')
    outside.deliverEmail.mockResolvedValueOnce('failed')
    expect(await sendAutoEmails(at('03T10:40'))).toEqual({ sent: 0, failed: 1 })
    const runs = await Promise.all([sendAutoEmails(at('03T10:45')), sendAutoEmails(at('03T10:45')), sendAutoEmails(at('03T10:45'))])
    expect(runs.reduce((n, r) => n + r.sent, 0)).toBe(1)
    outside.deliverEmail.mockResolvedValueOnce('refused')
    await book('04T10:00')
    expect(await sendAutoEmails(at('04T10:40'))).toEqual({ sent: 0, failed: 0 })
    expect(await run('04T10:45')).toEqual([])
  })

  it('leaves reminders as they were', async () => {
    await has(email('before', 1440))
    await book('04T10:00')
    expect(await sendDueReminders(at('03T10:05'))).toEqual({ sent: 1, failed: 0 })
    expect(await run('03T10:05')).toEqual(['before Gus > Gus@example.com'])
    expect(await sendDueReminders(at('03T10:20'))).toEqual({ sent: 0, failed: 0 })
  })

  it('refuses anything that could stop the job for everyone', async () => {
    const good = email('after', 0)
    for (const bad of [{ ...good, on: 'never' }, { ...good, minutes: '60' }, { ...good, minutes: -1 }, { ...good, since: 'soon' }, { ...good, id: 'A B' }, { on: 'after' }, 'hello', [good], null]) {
      await expect(has(bad as never), JSON.stringify(bad)).rejects.toMatchObject({ code: '23514' })
    }
    await expect(has(...Array.from({ length: 11 }, (_, i) => email('after', i)))).rejects.toMatchObject({ code: '23514' })
    // Saved another way than our form, with nothing to say: skipped, and never looked at again.
    await has({ ...good, subject: '' }, { ...good, id: 'fine', again: 'maybe' as never }, email('after', 5))
    await book('03T10:00')
    expect(await run('03T10:40')).toEqual(['after Gus > Gus@example.com'])
    expect(await sql`SELECT 1 FROM public.booking_emails`).toHaveLength(3)
    for (const table of ['booking_emails', 'email_stops']) await expect(as(sql, ann.user, (tx) => tx`SELECT 1 FROM ${tx(`public.${table}`)}`)).rejects.toThrow(/permission denied/)
  })

  it('goes to each guest of a group event', async () => {
    await has(email('after', 0), email('no_show', 0))
    const session = await book('03T10:00', { places: 5, guest_email: null, guest_name: 'Group' })
    const place = (name: string) => book('03T10:00', { session_id: session, guest_name: name, guest_email: `${name.toLowerCase()}@example.com` })
    await place('Ada')
    const bob = await place('Bob')
    expect(await setNoShow(session, true, at('03T10:20'))).toBe(false)
    expect(await setNoShow(bob, true, at('03T10:20'))).toBe(true)
    expect((await run('03T10:40')).sort()).toEqual(['after Ada > ada@example.com', 'no_show Bob > bob@example.com'])
  })
})
