import postgres from 'postgres'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { adminDb } from '@/db/server'
import type { EmailMessage } from '@/lib/booking/emails'
import { bookAction, checkCode } from '@/app/b/[business]/[page]/actions'
import { codesFor, findCode, takesCodes } from '@/lib/booking/discount-codes'
import { buyOffer } from '@/app/o/[token]/actions'
import { bookWithClientLink } from '@/app/c/[token]/actions'
import { clientLink, clientLinkUrl } from '@/lib/booking/client-links'
import { justOne } from '@/lib/booking/hosting'
import { afterPurchase, buy, buyersOf, canBeBooked, changePackage, confirmPaidPurchase, makePackage, offerById, offerUrl, offersFor, purchaseUrl, refundPurchase, stopBuying, syncPurchase } from '@/lib/booking/offers'
import { checkOpenInvoices, closeInvoice, invoiceById, invoiceIdFromToken, invoicesFor, invoiceUrl, isOverdue, makeInvoice, sendInvoice } from '@/lib/booking/invoices'
import { processStripeEvent } from '@/lib/stripe/events'
import { acceptRequest, bookCall, cancelBooking, confirmPaidCheckout, findPublicPage, releaseHold, type BookResult } from '@/lib/booking/server'
import { DB_URL, as, createUser, resetDatabase } from './helpers'

// What businesses sell, on their own Stripe account: discount codes (D-171).

const outside = vi.hoisted(() => {
  process.env.GOOGLE_TOKEN_ENCRYPTION_KEY = 'A'.repeat(43) + '='
  return {
    sendEmail: vi.fn(async (..._args: unknown[]) => true),
    checkout: vi.fn(async (...args: unknown[]) => { const id = `cs_${Math.random().toString(36).slice(2)}`; void args; return { id, url: `https://checkout.stripe.com/c/pay/${id}` } }),
    refund: vi.fn(async (..._args: unknown[]) => ({})), setCookie: vi.fn(),
    session: vi.fn(async (..._args: unknown[]) => ({ payment_status: 'paid', payment_intent: 'pi_synced' })),
    /** What Stripe says about any invoice when asked. */
    invoice: vi.fn(async (..._args: unknown[]): Promise<object> => ({ id: 'in_1', status: 'open' })),
    finalize: vi.fn(async (id: string, ..._args: unknown[]): Promise<object> => ({ id, status: 'open', number: 'IDA-0001', due_date: null })),
    /** Every other request about invoices: what it was, what was sent and for whom. */
    billing: vi.fn((..._args: unknown[]) => {}),
  }
})
vi.mock('@/lib/google/calendar', async (original) => ({ ...(await original<object>()), busyTimes: vi.fn(async () => []), recentBusyTimes: vi.fn(async () => []), createBookingEvent: vi.fn(), updateBookingEvent: vi.fn(), deleteBookingEvent: vi.fn() }))
vi.mock('@/lib/email/server', () => ({ isEmailConfigured: true, sendEmail: outside.sendEmail, deliverEmail: vi.fn(async () => 'sent') }))
vi.mock('@/lib/stripe/server', async (original) => ({ ...(await original<object>()), stripeLivemode: false, stripe: () => ({ checkout: { sessions: { create: outside.checkout, retrieve: outside.session } }, refunds: { create: outside.refund },
  customers: { list: async (q: { email: string }) => ({ data: q.email === 'known@example.com' ? [{ id: 'cus_known' }] : [] }), create: async (d: object, o: object) => { outside.billing('customer', d, o); return { id: 'cus_new' } } },
  invoiceItems: { create: async (d: object, o: object) => outside.billing('item', d, o) },
  invoices: {
    create: async (d: object, o: object) => { outside.billing('invoice', d, o); return { id: `in_${outside.billing.mock.calls.length}` } }, finalizeInvoice: outside.finalize, retrieve: outside.invoice,
    del: async (id: string) => outside.billing('del', id), voidInvoice: async (id: string, _d: object, o: object) => { outside.billing('void', id, o); return { id, status: 'void' } }, pay: async (id: string, d: object, o: object) => { outside.billing('pay', d, o); return { id, status: 'paid', status_transitions: { paid_at: 1_900_000_000 } } },
  } }) }))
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
    await sql`DELETE FROM public.purchases`
    await sql`DELETE FROM public.client_links`
    await sql`DELETE FROM public.offers`
    await sql`DELETE FROM public.discount_codes`
    await sql`DELETE FROM public.invoices`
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

  describe('packages (D-172)', () => {
    const settings = { title: 'Lesson', durationMinutes: 60, locationType: 'video_link' as const, locationDetail: 'https://meet.example.com/ida', minNoticeMinutes: 60, windowDays: 60, reminders: [60] }
    const pack = async (over: { priceCents?: number; sessions?: number } = {}) => (await offerById(await makePackage(ida.account, ida.id, { title: '8 lessons', priceCents: 36_000, sessions: 8, ...over }, settings, justOne(ida.host))))!
    const ada = { name: 'Ada Buyer', email: 'ada@example.com' }
    const purchase = async () => (await sql`SELECT * FROM public.purchases ORDER BY created_at DESC, id LIMIT 1`)[0]
    const tokenOf = (url?: string) => url!.split('/').pop()!
    const paid = (session: string, over: object = {}) => ({ id: `evt_${Math.random()}`, type: 'checkout.session.completed', account: 'acct_ida', livemode: false, created: 1, data: { object: { id: session, mode: 'payment', payment_status: 'paid', payment_intent: 'pi_pack', metadata: { purchase_id: 'x' }, ...over } } }) as unknown as Parameters<typeof processStripeEvent>[0]

    it('sells 8 sessions with a code, then books the first one', async () => {
      const id = await code('SPRING20', { max: 1 })
      const offer = await pack()
      const form = new FormData()
      for (const [k, v] of Object.entries({ name: ada.name, email: 'ADA@example.com', website: '', code: 'spring20' })) form.set(k, v)
      await expect(buyOffer(tokenOf(offerUrl(offer.id)), {}, form)).rejects.toMatchObject({ digest: expect.stringContaining('checkout.stripe.com') })
      const [asked, options] = outside.checkout.mock.lastCall! as [{ success_url: string; cancel_url: string; payment_intent_data: object; customer_email: string }, object]
      expect(charged()).toMatchObject({ unit_amount: 28_800, product_data: { name: '8 lessons', description: 'Ida Host · 8 sessions · SPRING20: 20% off' } })
      expect(options).toEqual({ stripeAccount: 'acct_ida' })
      // Nothing for us: Ida is on Pro.
      expect(asked.payment_intent_data).not.toHaveProperty('application_fee_amount')
      expect(asked.customer_email).toBe('ada@example.com')
      const before = await purchase()
      expect(before).toMatchObject({ status: 'pending', price_cents: 28_800, discount_cents: 7200, sessions: 8, client_link_id: null })
      expect(await used(id)).toBe(1)
      expect(outside.sendEmail).not.toHaveBeenCalled()

      // Stripe says it's paid, twice.
      const event = paid(before.stripe_checkout_session_id as string)
      expect(await processStripeEvent(event)).toBe(true)
      expect(await processStripeEvent(event)).toBe(false)
      expect(await confirmPaidPurchase(before.stripe_checkout_session_id as string, 'pi_again')).toBeNull()
      const after = await purchase()
      expect(after).toMatchObject({ status: 'paid', stripe_payment_intent_id: 'pi_pack' })
      const link = (await clientLink(after.client_link_id as string))!
      expect(link).toMatchObject({ guestName: ada.name, guestEmail: ada.email, left: 8, total: 8, title: 'Lesson', page: { durationMinutes: 60, priceCents: null, reminders: [60], hostMembershipId: ida.host, forClientLink: true, unlisted: true } })
      expect(link.page.id).not.toBe(offer.bookingPageId)
      expect(emailsTo(ada.email)).toHaveLength(1)
      expect(emailsTo(ada.email)[0].text).toContain(clientLinkUrl(link.id))
      expect(emailsTo(ada.email)[0].text).toContain('$288, with $72 off')
      expect(emailsTo('ida@example.com').map((m) => m.subject)).toEqual(['Ada Buyer bought 8 lessons'])
      expect((await buyersOf(offer.id)).map((b) => b.buyerName)).toEqual([ada.name])

      const start = new Date(Date.now() + 5 * 86_400_000); start.setUTCHours(10, 0, 0, 0)
      while ([0, 6].includes(start.getUTCDay())) start.setUTCDate(start.getUTCDate() + 1)
      const pick = new FormData()
      for (const [k, v] of Object.entries({ start: start.toISOString(), timezone: 'UTC' })) pick.set(k, v)
      await expect(bookWithClientLink(tokenOf(clientLinkUrl(link.id)), {}, pick)).rejects.toMatchObject({ digest: expect.stringContaining('/c/') })
      expect((await clientLink(link.id))!.left).toBe(7)
      expect((await sql`SELECT status, price_cents FROM public.bookings WHERE client_link_id = ${link.id}`)[0]).toEqual({ status: 'confirmed', price_cents: null })
    })

    it('costs nothing with a code for all of it, and takes our fee only on Free', async () => {
      await code('GIFT', { percent: 100 })
      const { found } = await findCode(ida.account, 'GIFT', now) as { found: Parameters<typeof buy>[2] }
      const offer = await pack()
      const r = await buy(offer, ada, found)
      expect(outside.checkout).not.toHaveBeenCalled()
      const p = await purchase()
      expect(r).toEqual({ ok: true, url: purchaseUrl(p.id as string) })
      expect(p).toMatchObject({ status: 'paid', price_cents: 0, client_link_id: expect.any(String) })
      expect(emailsTo(ada.email)[0].text).toContain('Nothing, with a discount code')
      await sql`UPDATE public.licenses SET status = 'refunded', refunded_at = now() WHERE business_id = ${ida.account}`
      await buy(offer, ada, undefined)
      await sql`UPDATE public.licenses SET status = 'active', refunded_at = NULL WHERE business_id = ${ida.account}`
      expect(outside.checkout.mock.lastCall![0]).toMatchObject({ payment_intent_data: { application_fee_amount: expect.any(Number) } })
    })

    it('keeps what people bought when it’s changed, and copies who hosts', async () => {
      const offer = await pack()
      await buy(offer, ada, undefined)
      const { stripe_checkout_session_id: session } = await purchase()
      await changePackage({ id: offer.id, businessId: ida.account, bookingPageId: offer.bookingPageId! }, { title: '3 long lessons', priceCents: 20_000, sessions: 3 }, { ...settings, durationMinutes: 90 }, justOne(ida.host))
      // Paid after the change: they get the number they paid for.
      await confirmPaidPurchase(session as string, 'pi_1')
      const p = await purchase()
      expect(p).toMatchObject({ title: '8 lessons', sessions: 8, price_cents: 36_000 })
      const link = (await clientLink(p.client_link_id as string))!
      expect(link.total).toBe(8)
      await changePackage({ id: offer.id, businessId: ida.account, bookingPageId: offer.bookingPageId! }, { title: '3 short lessons', priceCents: 20_000, sessions: 3 }, { ...settings, durationMinutes: 15 })
      expect((await clientLink(link.id))!.page.durationMinutes).toBe(link.page.durationMinutes)
      expect(await offersFor(ida.account, 'package')).toEqual([expect.objectContaining({ title: '3 short lessons', sold: 1 })])
      expect(await offersFor(ida.account, 'payment')).toEqual([])
    })

    it('turns the link off after a full refund in Stripe, and not after part of one', async () => {
      const offer = await pack()
      await buy(offer, ada, undefined)
      await confirmPaidPurchase((await purchase()).stripe_checkout_session_id as string, 'pi_9')
      const link = (await purchase()).client_link_id as string
      await refundPurchase({ payment_intent: 'pi_9', amount_refunded: 36_000, refunded: true }, 'acct_someone_else')
      expect(await purchase()).toMatchObject({ status: 'paid', refunded_cents: 0 })
      await refundPurchase({ payment_intent: 'pi_9', amount_refunded: 4500, refunded: false }, 'acct_ida')
      expect(await purchase()).toMatchObject({ status: 'paid', refunded_cents: 4500 })
      expect((await clientLink(link))!.endedAt).toBeNull()
      await refundPurchase({ payment_intent: 'pi_9', amount_refunded: 36_000, refunded: true }, 'acct_ida')
      expect(await purchase()).toMatchObject({ status: 'refunded', refunded_cents: 36_000 })
      expect((await clientLink(link))!.endedAt).not.toBeNull()
    })

    it('gives a code back when they stop, and can’t be bought once it’s off or nobody can host it', async () => {
      const id = await code('ONE', { max: 1 })
      const { found } = await findCode(ida.account, 'ONE', now) as { found: Parameters<typeof buy>[2] }
      const offer = await pack()
      const both = await Promise.all([buy(offer, ada, found), buy(offer, { ...ada, email: 'bo@example.com' }, found)])
      expect(both.filter((r) => r.ok)).toHaveLength(1)
      expect(both.find((r) => !r.ok)).toEqual({ ok: false, reason: 'code' })
      const p = await purchase()
      await stopBuying(p.id as string)
      expect(await used(id)).toBe(0)
      // They'd kept Stripe's page open and paid after all, so they still get it.
      await syncPurchase(p.id as string, 'cs_other')
      expect((await purchase()).status).toBe('expired')
      await processStripeEvent(paid(p.stripe_checkout_session_id as string))
      expect((await purchase()).status).toBe('paid')

      await sql`UPDATE public.booking_pages SET active = false WHERE id = ${offer.bookingPageId}`
      const closed = (await offersFor(ida.account, 'package'))[0]
      expect(await canBeBooked(closed)).toBe(false)
      const form = new FormData()
      form.set('name', 'Bo'); form.set('email', 'bo@example.com')
      expect(await buyOffer(tokenOf(offerUrl(offer.id)), {}, form)).toMatchObject({ message: expect.stringContaining('can’t be bought') })
      expect(await buyOffer('made.up', {}, form)).toMatchObject({ message: expect.stringContaining('can’t be bought') })
    })

    it('is confirmed by the page they come back to when Stripe’s message is late', async () => {
      await buy(await pack({ sessions: 1 }), ada, undefined)
      const p = await purchase()
      await syncPurchase(p.id as string, p.stripe_checkout_session_id as string)
      expect(await purchase()).toMatchObject({ status: 'paid', stripe_payment_intent_id: 'pi_synced' })
      expect(emailsTo(ada.email)[0].subject).toBe('Book your session with Ida Host')
    })

    it('can only be read or changed by the server, and goes with the account', async () => {
      await buy(await pack(), ada, undefined)
      for (const table of ['offers', 'purchases']) await expect(as(sql, ida.id, (tx) => tx`SELECT * FROM ${tx(`public.${table}`.split('.')[1])}`)).rejects.toThrow(/permission denied/)
      const other = await createUser(sql, 'pia@example.com', 'Pia Other')
      const account = await as(sql, other, async (tx) => (await tx<{ id: string }[]>`SELECT public.create_personal_account('Pia Other', 'pia', 'UTC') AS id`)[0].id)
      const [{ host }] = await sql`SELECT host_membership_id AS host FROM public.booking_pages WHERE business_id = ${account}`
      const id = await makePackage(account, other, { title: 'Two', priceCents: 5000, sessions: 2 }, settings, justOne(host as string))
      await sql`INSERT INTO public.purchases (business_id, offer_id, title, sessions, buyer_name, buyer_email, price_cents, status, stripe_checkout_session_id) VALUES (${account}, ${id}, 'Two', 2, 'Bo', 'bo@example.com', 5000, 'pending', 'cs_pia')`
      await confirmPaidPurchase('cs_pia', 'pi_pia')
      await sql`DELETE FROM public.businesses WHERE id = ${account}`
      expect(await sql`SELECT 1 FROM public.purchases WHERE business_id = ${account} UNION ALL SELECT 1 FROM public.offers WHERE business_id = ${account} UNION ALL SELECT 1 FROM public.client_links WHERE business_id = ${account}`).toHaveLength(0)
    })
  })

  describe('payment links (D-173)', () => {
    const link = async (cents = 12_000) => (await offerById((await sql`INSERT INTO public.offers (business_id, title, description, price_cents, created_by) VALUES (${ida.account}, 'Workshop materials', 'Paints and paper', ${cents}, ${ida.id}) RETURNING id`)[0].id as string))!
    const bo = { name: 'Bo Payer', email: 'bo@example.com' }

    it('takes a payment without a booking, and tells both people', async () => {
      const offer = await link()
      const r = await buy(offer, bo, undefined) as { ok: true; url: string }
      expect(r.url).toContain('checkout.stripe.com')
      expect(charged()).toMatchObject({ unit_amount: 12_000, product_data: { name: 'Workshop materials', description: 'Ida Host' } })
      const [p] = await sql`SELECT * FROM public.purchases`
      expect(await confirmPaidPurchase(p.stripe_checkout_session_id as string, 'pi_link')).toBe(p.id)
      await afterPurchase(p.id as string)
      const [after] = await sql`SELECT * FROM public.purchases`
      expect(after).toMatchObject({ status: 'paid', sessions: null, client_link_id: null, price_cents: 12_000 })
      expect(await sql`SELECT 1 FROM public.client_links WHERE business_id = ${ida.account}`).toHaveLength(0)
      const [receipt] = emailsTo(bo.email)
      expect(receipt.subject).toBe('Your payment to Ida Host')
      expect(receipt.text).toContain(purchaseUrl(p.id as string))
      expect(receipt.text).toContain('Paid: $120')
      expect(emailsTo('ida@example.com')[0].subject).toBe('Bo Payer paid for Workshop materials')
      // The same person can pay again.
      expect((await buy(offer, bo, undefined)).ok).toBe(true)
      expect((await offersFor(ida.account, 'payment'))[0].sold).toBe(1)
    })

    it('needs Stripe, and takes codes', async () => {
      const offer = await link()
      await code('HALF', { percent: 50 })
      const { found } = await findCode(ida.account, 'HALF', now) as { found: Parameters<typeof buy>[2] }
      await buy(offer, bo, found)
      expect(charged().unit_amount).toBe(6000)
      await sql`UPDATE public.stripe_accounts SET charges_enabled = false WHERE business_id = ${ida.account}`
      expect(await buy(offer, bo, undefined)).toEqual({ ok: false, reason: 'unready' })
      await sql`UPDATE public.stripe_accounts SET charges_enabled = true WHERE business_id = ${ida.account}`
      // The payment page didn't open, so the code isn't used.
      outside.checkout.mockRejectedValueOnce(new Error('Stripe is down'))
      await expect(buy(offer, bo, found)).rejects.toThrow('Stripe is down')
      expect(await sql`SELECT status FROM public.purchases ORDER BY created_at DESC, status LIMIT 2`).toEqual(expect.arrayContaining([{ status: 'expired' }]))
    })
  })

  describe('invoices (D-174)', () => {
    const lines = [{ what: 'Logo design', quantity: 1, cents: 40_000 }, { what: 'Changes', quantity: 1.5, cents: 8000 }]
    const bill = async (email = 'client@example.com', note: string | null = 'Thanks!') => {
      const made = await makeInvoice(ida.account, ida.id, { name: 'Cleo Client', email }, { lines, note, dueInDays: 14 })
      if (!made.ok) throw new Error(made.reason)
      return (await invoiceById(made.id))!
    }
    const asked = (what: string) => outside.billing.mock.calls.filter((c) => c[0] === what)
    let n = 0
    const event = (type: string, object: object, account = 'acct_ida') => processStripeEvent({ id: `evt_invoice_${++n}`, type, account, livemode: false, created: 1_900_000_000, data: { object } } as never)

    it('is made on the business’s own account and emailed by us', async () => {
      const invoice = await bill()
      expect(invoice).toMatchObject({ status: 'open', totalCents: 52_000, number: 'IDA-0001', stripeAccountId: 'acct_ida' })
      expect(asked('customer')).toHaveLength(1)
      expect(asked('invoice')[0]).toEqual(['invoice', expect.objectContaining({ customer: 'cus_new', collection_method: 'send_invoice', days_until_due: 14, auto_advance: false, description: 'Thanks!', metadata: { invoice_id: invoice.id } }), expect.objectContaining({ stripeAccount: 'acct_ida' })])
      expect(asked('item').map((c) => c[1])).toEqual([expect.objectContaining({ invoice: invoice.stripeInvoiceId, amount: 40_000, description: 'Logo design' }), expect.objectContaining({ amount: 12_000, description: 'Changes (1.5 × $80)' })])
      expect(await sendInvoice(invoice, { fullName: 'Ida Host', email: 'ida@example.com' })).toBe(true)
      const [email] = emailsTo('client@example.com')
      expect(email.subject).toBe('Invoice IDA-0001 from Ida Host')
      for (const t of ['Logo design: $400', 'Changes (1.5 × $80): $120', 'Total: $520', 'Thanks!', invoiceUrl(invoice.id)!]) expect(email.text).toContain(t)
      expect(invoiceIdFromToken(invoiceUrl(invoice.id)!.split('/').pop()!)).toBe(invoice.id)
      expect(invoiceIdFromToken(purchaseUrl(invoice.id)!.split('/').pop()!)).toBeNull()
      // Somebody they've billed before stays one customer.
      outside.billing.mockClear()
      await bill('known@example.com', null)
      expect(asked('customer')).toHaveLength(0)
      expect(asked('invoice')[0][1]).toMatchObject({ customer: 'cus_known' })
    })

    it('leaves nothing behind when Stripe refuses it', async () => {
      outside.finalize.mockRejectedValueOnce(new Error('No'))
      await expect(bill()).rejects.toThrow('No')
      expect(asked('del')).toHaveLength(1)
      expect(await sql`SELECT 1 FROM public.invoices`).toHaveLength(0)
      await sql`UPDATE public.stripe_accounts SET charges_enabled = false WHERE business_id = ${ida.account}`
      expect(await makeInvoice(ida.account, ida.id, { name: 'C', email: 'c@example.com' }, { lines, note: null, dueInDays: 0 })).toEqual({ ok: false, reason: 'unready' })
      await sql`UPDATE public.stripe_accounts SET charges_enabled = true WHERE business_id = ${ida.account}`
    })

    it('is paid once, whoever says so first, and only by its own account', async () => {
      const invoice = await bill()
      const paid = { id: invoice.stripeInvoiceId, status: 'paid', status_transitions: { paid_at: 1_900_000_000 } }
      await event('invoice.paid', paid, 'acct_other')
      expect((await invoiceById(invoice.id))!.status).toBe('open')
      await event('invoice.paid', paid)
      expect(await invoiceById(invoice.id)).toMatchObject({ status: 'paid', paidAt: new Date(1_900_000_000_000) })
      expect(emailsTo('ida@example.com').map((e) => e.subject)).toEqual(['Cleo Client paid your invoice for $520'])
      outside.invoice.mockResolvedValue(paid)
      await event('invoice.paid', paid)
      await checkOpenInvoices(ida.account)
      expect(emailsTo('ida@example.com')).toHaveLength(1)
      // Without a message from Stripe, looking at the list finds out.
      const other = await bill()
      outside.invoice.mockResolvedValue({ ...paid, id: other.stripeInvoiceId })
      await checkOpenInvoices(ida.account)
      expect((await invoicesFor(ida.account)).map((i) => i.status)).toEqual(['paid', 'paid'])
      expect(emailsTo('ida@example.com')).toHaveLength(2)
      outside.invoice.mockResolvedValue({ id: 'in_1', status: 'open' })
    })

    it('can be cancelled, marked paid or run late', async () => {
      const [late, cash] = [await bill(), await bill()]
      expect(isOverdue(late)).toBe(false)
      expect(isOverdue(late, new Date(late.dueAt.getTime() + 1))).toBe(true)
      await sendInvoice({ ...late, dueAt: new Date('2020-01-01T00:00:00Z') }, { fullName: 'Ida Host', email: 'ida@example.com' })
      expect(emailsTo('client@example.com')[0].subject).toBe('Overdue: invoice IDA-0001 from Ida Host')
      await closeInvoice(late, 'void')
      await closeInvoice(cash, 'paid')
      expect(asked('pay')[0][1]).toEqual({ paid_out_of_band: true })
      expect((await invoiceById(late.id))!.status).toBe('void')
      expect((await invoiceById(cash.id))!.status).toBe('paid')
      // They marked it themselves, so there's nothing to tell them.
      expect(emailsTo('ida@example.com')).toHaveLength(0)
      expect(isOverdue({ ...late, status: 'void', dueAt: new Date(0) })).toBe(false)
      await expect(as(sql, ida.id, (tx) => tx`SELECT * FROM public.invoices`)).rejects.toThrow('permission denied')
    })
  })
})
