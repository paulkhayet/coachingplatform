import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import postgres from 'postgres'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { DELETE as unsubscribe } from '@/app/api/v1/hooks/[id]/route'
import { POST as subscribe } from '@/app/api/v1/hooks/route'
import { GET as bookings } from '@/app/api/v1/bookings/route'
import { GET as me } from '@/app/api/v1/me/route'
import { adminDb } from '@/db/server'
import { MAX_KEYS, deleteKey, keysFor, makeKey, zapierFor } from '@/lib/api/keys'
import type { EmailMessage } from '@/lib/booking/emails'
import { bookCall, cancelBooking, findPublicPage, rescheduleBooking } from '@/lib/booking/server'
import type { EventBody } from '@/lib/webhooks/payload'
import { GIVE_UP_MS, sendWebhooks, webhookById, webhooksFor } from '@/lib/webhooks/server'
import { DB_URL, as, createUser, resetDatabase } from './helpers'

// What Zapier needs from us (D-176), the way Zapier uses it: check the key, subscribe, hear about bookings, unsubscribe.

const outside = vi.hoisted(() => {
  process.env.GOOGLE_TOKEN_ENCRYPTION_KEY = 'A'.repeat(43) + '='
  return { sendEmail: vi.fn(async (..._args: unknown[]) => true) }
})
vi.mock('@/lib/google/calendar', async (original) => ({ ...(await original<object>()), busyTimes: vi.fn(async () => []), recentBusyTimes: vi.fn(async () => []), createBookingEvent: vi.fn(), updateBookingEvent: vi.fn(), deleteBookingEvent: vi.fn() }))
vi.mock('@/lib/email/server', () => ({ isEmailConfigured: true, sendEmail: outside.sendEmail, deliverEmail: vi.fn(async () => 'sent') }))

describe.skipIf(!DB_URL)('what Zapier needs (D-176)', () => {
  let sql: postgres.Sql
  let zapier: Server
  let address: string
  let ada: { id: string; account: string }
  let bo: { id: string; account: string }
  let status = 200
  const got: { path: string; body: EventBody }[] = []
  const now = new Date('2031-06-02T08:00:00Z') // a Monday
  const at = (d: number, h: number) => `2031-06-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:00:00.000Z`

  const ask = (key: string | null, method = 'GET', path = '/api/v1/me', body?: unknown) => new Request(`https://example.com${path}`, { method, headers: key ? { authorization: `Bearer ${key}` } : {}, ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }) })
  const listen = async (key: string, event: string, path = '/zap') => {
    const r = await subscribe(ask(key, 'POST', '/api/v1/hooks', { url: `${address}${path}`, event }))
    return { status: r.status, ...(await r.json() as { id?: string; message?: string }) }
  }
  const stop = (key: string, id: string) => unsubscribe(ask(key, 'DELETE', `/api/v1/hooks/${id}`), { params: Promise.resolve({ id }) })
  const book = async (start: string) => {
    const r = await bookCall((await findPublicPage('ada', '30min'))!, { start, name: 'Gus Guest', email: `g${start.slice(8, 13)}@example.com`, phone: '', notes: '', timezone: 'UTC', website: '' }, { answers: [], others: [] } as never, now)
    if (!('bookingId' in r)) throw new Error(JSON.stringify(r))
    return r.bookingId as string
  }
  const arrive = (n: number) => vi.waitFor(() => expect(got).toHaveLength(n), 3000)
  const key = async (who = ada) => (await makeKey(who.account, who.id)) as string
  const pro = (business: string) => sql`INSERT INTO public.licenses (business_id, product, source, livemode, seats, status) VALUES (${business}, 'pro', 'complimentary', false, 1, 'active')`

  beforeAll(async () => {
    process.env.DATABASE_URL = DB_URL!
    process.env.WEBHOOKS_ALLOW_LOCAL = '1'
    sql = postgres(DB_URL!, { max: 1, onnotice: () => {} })
    await resetDatabase(sql)
    const person = async (slug: string, name: string) => {
      const id = await createUser(sql, `${slug}@example.com`, name)
      return { id, account: await as(sql, id, async (tx) => (await tx<{ id: string }[]>`SELECT public.create_personal_account(${name}, ${slug}, 'UTC') AS id`)[0].id) }
    }
    ada = await person('ada', 'Ada Host')
    bo = await person('bob', 'Bob Other')
    await pro(ada.account)
    zapier = createServer((req, res) => {
      let body = ''
      req.on('data', (c) => { body += c })
      req.on('end', () => {
        got.push({ path: req.url!, body: JSON.parse(body) })
        res.writeHead(status).end()
      })
    })
    await new Promise<void>((ready) => zapier.listen(0, '127.0.0.1', ready))
    address = `http://127.0.0.1:${(zapier.address() as AddressInfo).port}`
  })
  afterAll(async () => {
    delete process.env.WEBHOOKS_ALLOW_LOCAL
    zapier?.close()
    await (adminDb() as unknown as { $client: postgres.Sql }).$client.end()
    await sql?.end()
  })
  beforeEach(async () => {
    status = 200
    await sql`DELETE FROM public.api_keys`
    await sql`DELETE FROM public.webhooks`
    await sql`DELETE FROM public.bookings`
    await sql`DELETE FROM public.rate_limits`
    got.length = 0
    outside.sendEmail.mockClear()
  })

  it('knows whose key it is, and turns away anything else', async () => {
    const k = await key()
    const r = await me(ask(k))
    expect([r.status, r.headers.get('cache-control')]).toEqual([200, 'no-store'])
    expect(await r.json()).toEqual({ id: ada.account, account: 'Ada Host', timezone: 'UTC' })
    const [saved] = await sql`SELECT * FROM public.api_keys`
    expect(JSON.stringify(saved)).not.toContain(k)
    expect(saved).toMatchObject({ ending: k.slice(-4), last_used_at: expect.any(Date) })
    for (const wrong of [null, 'nonsense', `sfk_${'a'.repeat(43)}`, k.slice(0, -1), `${k}x`]) expect((await me(ask(wrong))).status).toBe(401)
    // Never from the address, where it could end up in a log.
    expect((await me(ask(null, 'GET', `/api/v1/me?key=${k}`))).status).toBe(401)
    await deleteKey(bo.account, saved.id as string)
    expect((await me(ask(k))).status).toBe(200)
    await deleteKey(ada.account, saved.id as string)
    expect((await me(ask(k))).status).toBe(401)
  })

  it('subscribes a Zap, tells it about bookings, and stops when it’s turned off', async () => {
    const k = await key()
    const booked = await listen(k, 'booking.created', '/booked')
    const cancelled = await listen(k, 'booking.cancelled', '/cancelled')
    expect([booked.status, cancelled.status]).toEqual([201, 201])
    const id = await book(at(4, 10))
    await arrive(1)
    expect(got[0]).toMatchObject({ path: '/booked', body: { type: 'booking.created', booking: { id, guest: { name: 'Gus Guest' } } } })
    await rescheduleBooking(id, new Date(at(5, 11)), now) // nothing listens for this
    await cancelBooking(id, 'guest', now)
    await arrive(2)
    expect(got[1]).toMatchObject({ path: '/cancelled', body: { type: 'booking.cancelled', booking: { id, status: 'cancelled' } } })
    expect(await keysFor(ada.account)).toMatchObject([{ zaps: 2, by: 'Ada Host' }])
    // They're Zapier's, so they aren't among the webhooks people set up themselves.
    expect(await webhooksFor(ada.account)).toEqual([])
    expect(await webhookById(booked.id!)).toBeNull()
    // Nobody else's key can turn one off.
    expect((await stop(await key(bo), booked.id!)).status).toBe(204)
    expect(await sql`SELECT id FROM public.webhooks`).toHaveLength(2)
    expect((await stop(k, booked.id!)).status).toBe(204)
    expect((await stop(k, booked.id!)).status).toBe(204)
    expect((await stop(k, 'not-an-id')).status).toBe(204)
    await book(at(6, 10))
    await new Promise((r) => setTimeout(r, 100))
    expect(got).toHaveLength(2)
  })

  it('shows examples in the same shape as the real thing', async () => {
    const k = await key()
    const list = async (q = '') => (await (await bookings(ask(k, 'GET', `/api/v1/bookings${q}`))).json()) as EventBody[]
    const [made] = await list()
    expect(made.booking.guest.name).toBe('Example Guest')
    await listen(k, 'booking.created')
    const id = await book(at(4, 10))
    await arrive(1)
    const [latest, ...rest] = await list('?event=booking.created&limit=3')
    expect(rest).toEqual([])
    expect(latest.booking).toEqual(got[0].body.booking)
    expect(latest).toMatchObject({ id, type: 'booking.created' })
    const shape = (o: object): string => Object.entries(o).map(([name, v]) => (v && typeof v === 'object' && !Array.isArray(v) ? `${name}{${shape(v)}}` : name)).join()
    expect(shape(made)).toBe(shape(got[0].body))
    expect(shape((await list('?event=booking.cancelled'))[0])).toBe(shape(got[0].body))
    expect((await list('?event=booking.moved'))[0]).toMatchObject({ type: 'booking.moved', booking: { id } })
    expect((await bookings(ask(k, 'GET', '/api/v1/bookings?event=nope'))).status).toBe(400)
    expect((await bookings(ask(k, 'GET', '/api/v1/bookings?limit=999'))).status).toBe(400)
    // Another account's key sees none of it.
    const other = await (await bookings(ask(await key(bo)))).json() as EventBody[]
    expect(other[0].booking.guest.name).toBe('Example Guest')
  })

  it('refuses private addresses, nonsense, and the free plan', async () => {
    const k = await key()
    const send = (body: unknown, who = k) => subscribe(ask(who, 'POST', '/api/v1/hooks', body))
    delete process.env.WEBHOOKS_ALLOW_LOCAL
    for (const url of ['http://example.com/a', 'https://127.0.0.1/a', 'https://169.254.169.254/latest', 'https://localhost/a']) expect((await send({ url, event: 'booking.created' })).status).toBe(400)
    process.env.WEBHOOKS_ALLOW_LOCAL = '1'
    for (const body of ['{', {}, { url: address, event: 'booking.paid' }, { event: 'booking.created' }]) expect((await send(body)).status).toBe(400)
    const free = await send({ url: address, event: 'booking.created' }, await key(bo))
    expect([free.status, ((await free.json()) as { message: string }).message]).toEqual([403, 'Zapier is part of Pro. Get Pro in Settings → Plan.'])
    expect(await sql`SELECT id FROM public.webhooks`).toHaveLength(0)
  })

  it('forgets a Zap that’s gone, and says so when Zapier stops answering', async () => {
    const k = await key()
    await listen(k, 'booking.created')
    status = 410
    await book(at(4, 10))
    await vi.waitFor(async () => expect(await sql`SELECT id FROM public.webhooks`).toHaveLength(0), 3000)
    expect(outside.sendEmail.mock.calls.filter(([, m]) => (m as EmailMessage).subject.includes('stopped sending'))).toHaveLength(0)
    status = 500
    await listen(k, 'booking.created')
    await book(at(5, 10))
    await vi.waitFor(async () => expect((await sql`SELECT failing_since FROM public.webhooks`)[0].failing_since).not.toBeNull(), 3000)
    await sendWebhooks(new Date(Date.now() + GIVE_UP_MS + 60_000))
    expect(await sql`SELECT id FROM public.webhooks`).toHaveLength(0)
    const [to, email] = outside.sendEmail.mock.calls.find(([, m]) => (m as EmailMessage).subject.includes('stopped sending')) as [string, EmailMessage]
    expect([to, email.subject]).toEqual(['ada@example.com', 'We’ve stopped sending bookings to a Zap'])
    expect(email.text).toContain('turn the Zap off and on in Zapier')
  })

  it('ends a key when its maker leaves or steps down, with what it was listening to', async () => {
    const membership = async (role: string) => { await sql`INSERT INTO public.memberships (business_id, user_id, role, status) VALUES (${ada.account}, ${bo.id}, ${role}, 'active')` }
    const change = (set: Record<string, string>) => sql`UPDATE public.memberships SET ${sql(set)} WHERE business_id = ${ada.account} AND user_id = ${bo.id}`
    await sql`UPDATE public.businesses SET kind = 'business' WHERE id = ${ada.account}`
    await sql`UPDATE public.licenses SET product = 'team', seats = 5 WHERE business_id = ${ada.account}`
    await membership('admin')
    const mine = await key()
    for (const set of [{ role: 'coach' }, { status: 'inactive' }] as Record<string, string>[]) {
      const k = (await makeKey(ada.account, bo.id)) as string
      expect((await listen(k, 'booking.created')).status).toBe(201)
      await change(set)
      expect((await me(ask(k))).status).toBe(401)
      expect(await sql`SELECT id FROM public.webhooks`).toHaveLength(0)
      await change({ role: 'admin', status: 'active' })
    }
    expect((await me(ask(mine))).status).toBe(200)
  })

  it('has a most keys, a most requests, and is out of sight until it’s opened', async () => {
    const k = await key()
    for (let i = 1; i < MAX_KEYS; i++) await key()
    expect(await makeKey(ada.account, ada.id)).toBe('full')
    await me(ask(k))
    await sql`UPDATE public.rate_limits SET hits = 300`
    expect((await me(ask(k))).status).toBe(429)
    expect(zapierFor('ada@example.com')).toBe(false)
    process.env.ZAPIER_TESTERS = 'Ada@example.com, else@example.com'
    expect([zapierFor('ada@example.com'), zapierFor('bo@example.com')]).toEqual([true, false])
    delete process.env.ZAPIER_TESTERS
    // Signed-in people can't read them from the browser.
    await expect(as(sql, ada.id, (tx) => tx`SELECT * FROM public.api_keys`)).rejects.toThrow(/permission denied/)
  })
})
