import { createServer, type IncomingHttpHeaders, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import postgres from 'postgres'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { adminDb } from '@/db/server'
import type { WebhookEvent } from '@/db/schema'
import type { EmailMessage } from '@/lib/booking/emails'
import { bookCall, cancelBooking, findPublicPage, rescheduleBooking } from '@/lib/booking/server'
import type { EventBody } from '@/lib/webhooks/payload'
import { post, publicLookup } from '@/lib/webhooks/post'
import { MAX_WEBHOOKS, addWebhook, recentDeliveries, secretOf, sendWebhooks, setWebhookOn, testWebhook, webhookById, type Webhook } from '@/lib/webhooks/server'
import { signature } from '@/lib/webhooks/sign'
import { DB_URL, as, createUser, resetDatabase } from './helpers'

// Webhooks (D-175), sent to a real server on this computer.

const outside = vi.hoisted(() => {
  process.env.GOOGLE_TOKEN_ENCRYPTION_KEY = 'A'.repeat(43) + '='
  return { sendEmail: vi.fn(async (..._args: unknown[]) => true) }
})
vi.mock('@/lib/google/calendar', async (original) => ({ ...(await original<object>()), busyTimes: vi.fn(async () => []), recentBusyTimes: vi.fn(async () => []), createBookingEvent: vi.fn(), updateBookingEvent: vi.fn(), deleteBookingEvent: vi.fn() }))
vi.mock('@/lib/email/server', () => ({ isEmailConfigured: true, sendEmail: outside.sendEmail, deliverEmail: vi.fn(async () => 'sent') }))

describe.skipIf(!DB_URL)('webhooks (D-175)', () => {
  let sql: postgres.Sql
  let server: Server
  let address: string
  let wes: { id: string; account: string; host: string; page: string }
  let answer = 200
  const got: { path: string; headers: IncomingHttpHeaders; body: string }[] = []
  const now = new Date('2031-06-02T08:00:00Z') // a Monday
  /** Deliveries go by the real clock. */
  const real = new Date()
  const later = (ms: number) => new Date(real.getTime() + ms)
  const HOUR = 3_600_000
  const at = (d: number, h: number) => `2031-06-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:00:00.000Z`

  const hook = async (path = '/a', events: WebhookEvent[] = ['booking.created', 'booking.moved', 'booking.cancelled']) => (await addWebhook(wes.account, wes.id, `${address}${path}`, events)) as Webhook
  const book = async (start: string) => {
    const r = await bookCall((await findPublicPage('wes', '30min'))!, { start, name: 'Gus Guest', email: `g${start.slice(8, 13)}@example.com`, phone: '', notes: 'Hello', timezone: 'Europe/Paris', website: '' }, { answers: [], others: ['pal@example.com'] } as never, now)
    if (!('bookingId' in r)) throw new Error(JSON.stringify(r))
    return r.bookingId as string
  }
  const arrive = (n: number) => vi.waitFor(() => expect(got).toHaveLength(n), 3000)
  const settled = (id: string, n = 0) => vi.waitFor(async () => expect((await recentDeliveries(id))[n]?.attempts).toBeGreaterThan(0), 3000)
  const bodies = () => got.map((g) => JSON.parse(g.body) as EventBody)

  beforeAll(async () => {
    process.env.DATABASE_URL = DB_URL!
    process.env.WEBHOOKS_ALLOW_LOCAL = '1'
    sql = postgres(DB_URL!, { max: 1, onnotice: () => {} })
    await resetDatabase(sql)
    const id = await createUser(sql, 'wes@example.com', 'Wes Host')
    const account = await as(sql, id, async (tx) => (await tx<{ id: string }[]>`SELECT public.create_personal_account('Wes Host', 'wes', 'UTC') AS id`)[0].id)
    const [page] = await sql`SELECT id, host_membership_id AS host FROM public.booking_pages WHERE business_id = ${account}`
    wes = { id, account, host: page.host as string, page: page.id as string }
    server = createServer((req, res) => {
      let body = ''
      req.on('data', (c) => { body += c })
      req.on('end', () => {
        got.push({ path: req.url!, headers: req.headers, body })
        res.writeHead(answer, answer === 302 ? { location: `${address}/elsewhere` } : {}).end('A secret nobody should be shown')
      })
    })
    await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready))
    address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })
  afterAll(async () => {
    delete process.env.WEBHOOKS_ALLOW_LOCAL
    server?.close()
    await (adminDb() as unknown as { $client: postgres.Sql }).$client.end()
    await sql?.end()
  })
  beforeEach(async () => {
    answer = 200
    await sql`DELETE FROM public.webhooks`
    await sql`DELETE FROM public.bookings WHERE business_id = ${wes.account}`
    got.length = 0
    outside.sendEmail.mockClear()
  })

  it('tells them when something is booked, moved and cancelled, signed', async () => {
    const h = await hook('/all')
    await hook('/cancelled', ['booking.cancelled'])
    const id = await book(at(4, 10))
    await arrive(1)
    const [{ headers, body, path }] = got
    expect(path).toBe('/all')
    expect(headers['content-type']).toBe('application/json')
    expect(headers['webhook-signature']).toBe(signature(secretOf(h), String(headers['webhook-id']), Number(headers['webhook-timestamp']), body))
    expect(JSON.parse(body)).toMatchObject({
      id: headers['webhook-id'], type: 'booking.created',
      booking: {
        id, status: 'confirmed', title: expect.any(String), starts_at: at(4, 10), minutes: 30, timezone: 'UTC', event_type_id: wes.page, guest: { name: 'Gus Guest', email: 'g04T10@example.com', timezone: 'Europe/Paris' }, note: 'Hello',
        hosts: [{ name: 'Wes Host', email: 'wes@example.com' }], cancelled_by: null, payment_status: 'not_required', url: expect.stringContaining(`/app/bookings/${id}`),
      },
    })
    await rescheduleBooking(id, new Date(at(5, 11)), now)
    await arrive(2)
    expect(bodies()[1]).toMatchObject({ type: 'booking.moved', booking: { id, starts_at: at(5, 11) } })
    await cancelBooking(id, 'guest', now, 'Something came up')
    await arrive(4)
    expect(bodies().slice(2).map((b) => [b.type, b.booking.status, b.booking.cancelled_by, b.booking.cancellation_note])).toEqual(Array(2).fill(['booking.cancelled', 'cancelled', 'guest', 'Something came up']))
    expect(got.slice(2).map((g) => g.path).sort()).toEqual(['/all', '/cancelled'])
    // Once it's arrived, we don't keep what it said.
    await vi.waitFor(async () => expect((await recentDeliveries(h.id)).map((d) => [d.event, d.about, d.body, d.nextTryAt, d.lastError])).toEqual(['booking.cancelled', 'booking.moved', 'booking.created'].map((e) => [e, 'Gus Guest', null, null, null])), 3000)
  })

  it('tells them about each guest of a group event, and not about the event itself', async () => {
    await sql`UPDATE public.booking_pages SET places = 5 WHERE id = ${wes.page}`
    await hook()
    const a = await book(at(4, 10))
    await sql`UPDATE public.bookings SET guest_name = 'First' WHERE id = ${a}`
    const start = new Date(at(4, 10))
    const r = await bookCall((await findPublicPage('wes', '30min'))!, { start: start.toISOString(), name: 'Second', email: 'second@example.com', phone: '', notes: '', timezone: 'UTC', website: '' }, { answers: [] } as never, now)
    expect(r).toHaveProperty('bookingId')
    await arrive(2)
    expect(bodies().map((b) => b.booking.hosts)).toEqual(Array(2).fill([{ name: 'Wes Host', email: 'wes@example.com' }]))
    const [{ session_id: session }] = await sql`SELECT session_id FROM public.bookings WHERE id = ${a}`
    await cancelBooking(session as string, 'business', now)
    await arrive(4)
    expect(bodies().slice(2).map((b) => [b.type, b.booking.guest.name]).sort()).toEqual([['booking.cancelled', 'First'], ['booking.cancelled', 'Second']])
    await sql`UPDATE public.booking_pages SET places = NULL WHERE id = ${wes.page}`
  })

  it('tries again when it fails, and says it’s the same one', async () => {
    const h = await hook()
    answer = 500
    await book(at(4, 10))
    await arrive(1)
    await settled(h.id)
    let [d] = await recentDeliveries(h.id)
    expect(d).toMatchObject({ attempts: 1, lastError: 'It answered 500', deliveredAt: null })
    expect((await webhookById(h.id))!.failingSince).not.toBeNull()
    // It isn't due yet.
    await sql`UPDATE public.webhook_deliveries SET next_try_at = ${later(HOUR)}`
    expect(await sendWebhooks(real)).toEqual({ sent: 0, failed: 0 })
    answer = 204
    expect(await sendWebhooks(later(HOUR))).toEqual({ sent: 1, failed: 0 })
    expect(got).toHaveLength(2)
    expect([got[1].body, got[1].headers['webhook-id']]).toEqual([got[0].body, got[0].headers['webhook-id']])
    ;[d] = await recentDeliveries(h.id)
    expect(d).toMatchObject({ attempts: 2, body: null, nextTryAt: null, lastError: null })
    expect((await webhookById(h.id))!.failingSince).toBeNull()
  })

  it('is turned off after failing for three days, and whoever set it up is told once', async () => {
    const h = await hook()
    answer = 500
    await book(at(12, 10))
    await settled(h.id)
    await sql`UPDATE public.webhooks SET failing_since = ${real}`
    let when = real.getTime()
    let runs = 0
    while (!(await webhookById(h.id))!.offAt && runs < 20) {
      const [d] = await recentDeliveries(h.id)
      if (!d.nextTryAt) break
      if (runs === 0) await sql`UPDATE public.webhook_deliveries SET next_try_at = ${later(HOUR)}`
      when = runs === 0 ? later(HOUR).getTime() : d.nextTryAt.getTime()
      await sendWebhooks(new Date(when))
      runs++
    }
    expect(await webhookById(h.id)).toMatchObject({ offReason: 'failing' })
    expect(when - real.getTime()).toBeGreaterThanOrEqual(72 * HOUR)
    expect(when - real.getTime()).toBeLessThan(100 * HOUR)
    expect(runs).toBeLessThan(10)
    const told = outside.sendEmail.mock.calls.filter((c) => (c[1] as EmailMessage).subject.startsWith('We’ve stopped sending'))
    expect(told.map((c) => c[0])).toEqual(['wes@example.com'])
    expect((told[0][1] as EmailMessage).text).toContain('hasn’t answered for three days')
    // Nothing more is written down for it, until it's turned on again.
    got.length = 0
    await book(at(13, 10))
    expect(await recentDeliveries(h.id)).toHaveLength(1)
    answer = 200
    await setWebhookOn(h.id, true)
    await book(at(13, 11))
    await arrive(1)
  })

  it('stops at once when their software says it’s gone, and doesn’t follow redirects or show what came back', async () => {
    const h = await hook()
    answer = 302
    await book(at(4, 10))
    await settled(h.id)
    expect(got.map((g) => g.path)).toEqual(['/a'])
    expect((await recentDeliveries(h.id))[0].lastError).toBe('It sent us on to another address (302), which we don’t follow')
    answer = 410
    await book(at(4, 11))
    await vi.waitFor(async () => expect(await webhookById(h.id)).toMatchObject({ offReason: 'gone' }), 3000)
    expect((await recentDeliveries(h.id)).every((d) => d.nextTryAt === null && d.body === null)).toBe(true)
    expect(JSON.stringify(await recentDeliveries(h.id))).not.toContain('secret')
  })

  it('lets one that’s down hold up nobody else, and clears the old list', async () => {
    const [down, fine] = [await hook('/down'), await hook('/fine')]
    await setWebhookOn(down.id, false)
    await setWebhookOn(fine.id, false)
    const row = (id: string) => sql`INSERT INTO public.webhook_deliveries (webhook_id, event, about, body, next_try_at) VALUES (${id}, 'booking.created', 'G', '{}', ${real})`
    for (let i = 0; i < 15; i++) await row(down.id)
    await row(fine.id)
    await sql`UPDATE public.webhooks SET url = 'http://127.0.0.1:9/' WHERE id = ${down.id}`
    const r = await sendWebhooks(real)
    expect(r.sent).toBe(1)
    // Ten go at once. After that it's known to be down, so the rest wait.
    expect(r.failed).toBeLessThanOrEqual(10)
    const tried = (await recentDeliveries(down.id)).filter((d) => d.attempts > 0)
    expect(tried).toHaveLength(r.failed)
    expect(tried[0].lastError).toMatch(/Nothing answered|couldn’t connect/)
    await sql`UPDATE public.webhook_deliveries SET created_at = ${later(-31 * 24 * HOUR)} WHERE webhook_id = ${fine.id}`
    await sendWebhooks(real)
    expect(await recentDeliveries(fine.id)).toHaveLength(0)
  })

  it('never connects to a private address, whatever name leads there', async () => {
    delete process.env.WEBHOOKS_ALLOW_LOCAL
    try {
      expect(await post(`${address}/x`, {}, '{}')).toMatchObject({ ok: false })
      expect(await post('https://127.0.0.1/x', {}, '{}')).toMatchObject({ ok: false, error: expect.stringContaining('open internet') })
      for (const all of [true, false]) {
        const error = await new Promise<Error | null>((done) => publicLookup('localhost', { all }, (e) => done(e)))
        expect(error?.message).toContain('private address')
      }
      expect(got).toHaveLength(0)
    } finally {
      process.env.WEBHOOKS_ALLOW_LOCAL = '1'
    }
  })

  it('can be tried out, is limited in number, and only the server can read any of it', async () => {
    const h = await hook('/try', ['booking.cancelled'])
    expect(await testWebhook(h, now)).toEqual({ ok: true, code: 200 })
    expect(JSON.parse(got[0].body)).toMatchObject({ test: true, type: 'booking.cancelled', booking: { status: 'cancelled', guest: { name: 'Example Guest' } } })
    expect(await recentDeliveries(h.id)).toHaveLength(0)
    answer = 404
    expect(await testWebhook(h, now)).toEqual({ ok: false, code: 404, error: 'It answered 404' })
    expect((await webhookById(h.id))!.failingSince).toBeNull()
    for (let i = 1; i < MAX_WEBHOOKS; i++) await hook()
    expect(await addWebhook(wes.account, wes.id, `${address}/more`, ['booking.created'])).toBe('full')
    for (const table of ['webhooks', 'webhook_deliveries']) await expect(as(sql, wes.id, (tx) => tx`SELECT * FROM ${sql(`public.${table}`)}`)).rejects.toThrow('permission denied')
    expect((await sql`SELECT secret FROM public.webhooks LIMIT 1`)[0].secret).toMatch(/^v1\./)
  })
})
