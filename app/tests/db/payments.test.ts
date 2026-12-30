import postgres from 'postgres'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { adminDb } from '@/db/server'
import type { EmailMessage } from '@/lib/booking/emails'
import { bookAction, checkCode } from '@/app/b/[business]/[page]/actions'
import { codesFor, findCode, takesCodes } from '@/lib/booking/discount-codes'
import { acceptRequest, bookCall, cancelBooking, confirmPaidCheckout, findPublicPage, releaseHold, type BookResult } from '@/lib/booking/server'
import { DB_URL, as, createUser, resetDatabase } from './helpers'

// What businesses sell, on their own Stripe account: discount codes (D-171).

const outside = vi.hoisted(() => {
  process.env.GOOGLE_TOKEN_ENCRYPTION_KEY = 'A'.repeat(43) + '='
  return {
    sendEmail: vi.fn(async (..._args: unknown[]) => true),
    checkout: vi.fn(async (...args: unknown[]) => { const id = `cs_${Math.random().toString(36).slice(2)}`; void args; return { id, url: `https://checkout.stripe.com/c/pay/${id}` } }),
    refund: vi.fn(async (..._args: unknown[]) => ({})), setCookie: vi.fn(),
  }
})
vi.mock('@/lib/google/calendar', async (original) => ({ ...(await original<object>()), busyTimes: vi.fn(async () => []), recentBusyTimes: vi.fn(async () => []), createBookingEvent: vi.fn(), updateBookingEvent: vi.fn(), deleteBookingEvent: vi.fn() }))
vi.mock('@/lib/email/server', () => ({ isEmailConfigured: true, sendEmail: outside.sendEmail, deliverEmail: vi.fn(async () => 'sent') }))
vi.mock('@/lib/stripe/server', async (original) => ({ ...(await original<object>()), stripeLivemode: false, stripe: () => ({ checkout: { sessions: { create: outside.checkout } }, refunds: { create: outside.refund } }) }))
vi.mock('next/headers', () => ({ headers: async () => new Headers(), cookies: async () => ({ set: outside.setCookie, get: () => undefined }) }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

describe.skipIf(!DB_URL)('what businesses sell', () => {
  let sql: postgres.Sql
  let ida: { id: string; account: string; host: string; page: string }
  const now = new Date('2031-06-02T08:00:00Z') // a Monday
  const day = (d: number, h: number) => `2031-06-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:00:00.000Z`
  const emailsTo = (to: string) => outside.sendEmail.mock.calls.filter((c) => c[0] === to).map((c) => c[1] as EmailMessage)
  const charged = () => (outside.checkout.mock.lastCall![0] as { line_items: { price_data: { unit_amount: number; product_data: { description: string } } }[] }).line_items[0].price_data

  const code = async (name: string, over: { percent?: number; cents?: number; max?: number; ends?: Date; account?: string } = {}) => (await sql`INSERT INTO public.discount_codes (business_id, code, percent_off, amount_off_cents, max_uses, ends_at)
    VALUES (${over.account ?? ida.account}, ${name}, ${over.cents ? null : over.percent ?? 20}, ${over.cents ?? null}, ${over.max ?? null}, ${over.ends ?? null}) RETURNING id`)[0].id as string
  const used = async (id: string) => (await codesFor(ida.account)).find((c) => c.id === id)!.used
  const pub = async () => (await findPublicPage('ida', '30min'))!
  const input = (start: string, email: string) => ({ start, name: 'Gus Guest', email, phone: '', notes: '', timezone: 'UTC', website: '' })
  async function book(start: string, typed?: string, email = `g${start.slice(8, 13)}@example.com`): Promise<BookResult> {
    const found = typed ? await findCode(ida.account, typed, now) : undefined
    if (found && 'problem' in found) throw new Error(found.problem)
    return bookCall(await pub(), input(start, email), { answers: [], discount: found?.found }, now)
  }
  const saved = async (r: BookResult) => (await sql`SELECT * FROM public.bookings WHERE id = ${(r as { bookingId: string }).bookingId}`)[0]

  beforeAll(async () => {
    process.env.DATABASE_URL = DB_URL!
    sql = postgres(DB_URL!, { max: 1, onnotice: () => {} })
    await resetDatabase(sql)
    const id = await createUser(sql, 'ida@example.com', 'Ida Host')
    const account = await as(sql, id, async (tx) => (await tx<{ id: string }[]>`SELECT public.create_personal_account('Ida Host', 'ida', 'UTC') AS id`)[0].id)
    const [row] = await sql`SELECT id, host_membership_id AS host FROM public.booking_pages WHERE business_id = ${account}`
    ida = { id, account, host: row.host as string, page: row.id as string }
    await sql`INSERT INTO public.licenses (business_id, product, source, livemode, seats, status) VALUES (${account}, 'pro', 'complimentary', false, 1, 'active')`
    await sql`INSERT INTO public.stripe_accounts (business_id, stripe_account_id, livemode, charges_enabled) VALUES (${account}, 'acct_ida', false, true)`
  })
  afterAll(async () => {
    await (adminDb() as unknown as { $client: postgres.Sql }).$client.end()
    await sql?.end()
  })
  beforeEach(async () => {
    for (const f of Object.values(outside)) f.mockClear()
    await sql`DELETE FROM public.bookings WHERE business_id = ${ida.account}`
    await sql`DELETE FROM public.discount_codes`
    await sql`UPDATE public.booking_pages SET price_cents = 4500, places = NULL, needs_approval = false WHERE id = ${ida.page}`
  })

  describe('discount codes (D-171)', () => {
    it('takes off what it says, however it’s typed, and says so to everyone', async () => {
      const id = await code('SPRING20')
      const r = await book(day(3, 10), ' spring20 ')
      expect(r).toMatchObject({ ok: true, priceCents: 3600 })
      expect(charged()).toMatchObject({ unit_amount: 3600, product_data: { description: expect.stringContaining('SPRING20: 20% off') } })
      expect(await saved(r)).toMatchObject({ price_cents: 3600, discount_cents: 900, discount_code_id: id, status: 'pending_payment' })
      const session = (await saved(r)).stripe_checkout_session_id as string
      expect(await confirmPaidCheckout(session, 'pi_1')).toMatchObject({ confirmed: expect.any(String) })
      expect(await used(id)).toBe(1)
    })

    it('books at once when there’s nothing left to pay', async () => {
      await code('FREE', { percent: 100 })
      const r = await book(day(3, 10), 'FREE')
      expect(r).toEqual({ ok: true, bookingId: expect.any(String) })
      expect(await saved(r)).toMatchObject({ status: 'confirmed', payment_status: 'not_required', price_cents: null, discount_cents: 4500 })
      expect(outside.checkout).not.toHaveBeenCalled()
      expect(emailsTo('g03T10@example.com')).toHaveLength(1)
    })

    it('can’t be used more often than it says, even by two people at once', async () => {
      const id = await code('TWO', { max: 2 })
      // They all looked it up while it was still good.
      const { found } = await findCode(ida.account, 'TWO', now) as { found: Parameters<typeof bookCall>[2]['discount'] }
      const all = await Promise.all([9, 10, 11, 12].map(async (h) => bookCall(await pub(), input(day(4, h), `h${h}@example.com`), { answers: [], discount: found }, now)))
      expect(all.filter((r) => r.ok)).toHaveLength(2)
      expect(all.filter((r) => !r.ok)).toEqual([{ ok: false, reason: 'code' }, { ok: false, reason: 'code' }])
      expect(await sql`SELECT 1 FROM public.bookings WHERE business_id = ${ida.account}`).toHaveLength(2)
      expect(await findCode(ida.account, 'TWO', now)).toEqual({ problem: expect.stringContaining('as many times as it can') })
      // Not paying gives it back.
      await releaseHold((all.find((r) => r.ok) as { bookingId: string }).bookingId)
      expect(await used(id)).toBe(1)
      expect((await book(day(5, 9), 'TWO')).ok).toBe(true)
    })

    it('gives a use back when it’s cancelled and refunded, but not when it’s too late for a refund', async () => {
      const id = await code('ONCE', { max: 1 })
      const paid = async (start: string) => {
        const r = await book(start, 'ONCE') as { bookingId: string }
        await confirmPaidCheckout((await saved({ ok: true, ...r })).stripe_checkout_session_id as string, `pi_${start}`)
        return r.bookingId
      }
      await cancelBooking(await paid(day(4, 10)), 'guest', now)
      expect(outside.refund).toHaveBeenCalledTimes(1)
      expect(await used(id)).toBe(0)
      // An hour before.
      await cancelBooking(await paid(day(4, 11)), 'guest', new Date(day(4, 10)))
      expect(outside.refund).toHaveBeenCalledTimes(1)
      expect(await used(id)).toBe(1)
    })

    it('works for a place at a group event, and for a request, which keeps its price', async () => {
      const id = await code('TEN', { cents: 1000, max: 2 })
      await sql`UPDATE public.booking_pages SET places = 3 WHERE id = ${ida.page}`
      const place = await saved(await book(day(3, 10), 'TEN'))
      expect(place).toMatchObject({ price_cents: 3500, discount_cents: 1000, status: 'pending_payment' })
      // The group's own row has neither.
      expect((await sql`SELECT price_cents, discount_cents FROM public.bookings WHERE id = ${place.session_id}`)[0]).toEqual({ price_cents: null, discount_cents: null })
      await sql`UPDATE public.booking_pages SET places = NULL, needs_approval = true WHERE id = ${ida.page}`
      const asked = await book(day(4, 10), 'TEN') as { bookingId: string }
      expect(await saved({ ok: true, ...asked })).toMatchObject({ status: 'requested', price_cents: 3500 })
      expect(await used(id)).toBe(2)
      await acceptRequest(asked.bookingId, now)
      expect(emailsTo('g04T10@example.com').at(-1)!.text).toContain('$35')
    })

    it('isn’t any use when it’s over, off, or someone else’s', async () => {
      expect(await takesCodes(ida.account, now)).toBe(false)
      await code('OLD', { ends: new Date('2031-06-02T00:00:00Z') })
      await code('OFF')
      await sql`UPDATE public.discount_codes SET ended_at = now() WHERE code = 'OFF'`
      expect(await takesCodes(ida.account, now)).toBe(false)
      for (const typed of ['OLD', 'off']) expect(await findCode(ida.account, typed, now)).toEqual({ problem: 'This code has ended' })
      const other = await createUser(sql, `o${Date.now()}@example.com`, 'Olu Other')
      const account = await as(sql, other, async (tx) => (await tx<{ id: string }[]>`SELECT public.create_personal_account('Olu Other', 'olu', 'UTC') AS id`)[0].id)
      await code('THEIRS', { account })
      expect(await findCode(ida.account, 'THEIRS', now)).toEqual({ problem: expect.stringContaining('don’t know') })
      await expect(as(sql, ida.id, (tx) => tx`SELECT * FROM public.discount_codes`)).rejects.toThrow(/permission denied/)
    })

    it('is checked again by the form, which never books at another price than they saw', async () => {
      await code('SPRING20', { max: 1 })
      expect(await checkCode(ida.account, 'spring20')).toEqual({ code: 'SPRING20', percentOff: 20, amountOffCents: null })
      expect(await checkCode('nonsense', 'x')).toEqual({ problem: expect.any(String) })
      const start = new Date(Date.now() + 3 * 86_400_000); start.setUTCHours(10, 0, 0, 0)
      while ([0, 6].includes(start.getUTCDay())) start.setUTCDate(start.getUTCDate() + 1)
      const send = (typed: string, email = 'gus@example.com') => {
        const form = new FormData()
        for (const [k, v] of Object.entries({ start: start.toISOString(), name: 'Gus', email, timezone: 'UTC', code: typed })) form.set(k, v)
        return bookAction('ida', '30min', false, {}, form)
      }
      expect(await send('NOPE')).toMatchObject({ errors: { code: expect.stringContaining('don’t know') }, values: { code: 'NOPE' } })
      expect(outside.checkout).not.toHaveBeenCalled()
      await expect(send('spring20')).rejects.toMatchObject({ digest: expect.stringContaining('checkout.stripe.com') })
      expect(charged().unit_amount).toBe(3600)
      start.setUTCHours(11)
      expect(await send('SPRING20', 'two@example.com')).toMatchObject({ errors: { code: expect.stringContaining('as many times') } })
    })
  })
})
