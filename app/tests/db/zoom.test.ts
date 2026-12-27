import { createHash } from 'node:crypto'
import postgres from 'postgres'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { adminDb } from '@/db/server'
import { zoomSignature } from '@/lib/zoom/webhook'
import { DB_URL, createUser, resetDatabase } from './helpers'

// What we send Zoom, and what we do with its answers (D-140). A stand-in for Zoom takes every request; the rest is real.

vi.hoisted(() => {
  process.env.GOOGLE_TOKEN_ENCRYPTION_KEY = 'A'.repeat(43) + '='
  process.env.ZOOM_CLIENT_ID = 'cid'
  process.env.ZOOM_CLIENT_SECRET = 'shh'
  process.env.ZOOM_WEBHOOK_SECRET_TOKEN = 'webhook-token'
})
const signedIn = vi.hoisted(() => ({ user: { id: '', email: '' } }))
const jar = vi.hoisted(() => new Map<string, string>())
vi.mock('next/headers', () => ({ cookies: async () => ({ get: (k: string) => jar.has(k) ? { value: jar.get(k)! } : undefined, set: (k: string, v: string) => { jar.set(k, v) }, delete: ({ name }: { name: string }) => { jar.delete(name) } }) }))
vi.mock('next/navigation', () => ({ redirect: (to: string) => { throw new Error(`to ${to}`) } }))
vi.mock('@/lib/workspace', () => ({ requireWorkspace: async () => ({ user: signedIn.user }) }))

const { createZoomMeeting, deleteZoomMeeting, disconnectZoom, getZoomConnection, updateZoomMeeting, zoomForHost } = await import('@/lib/zoom/server')
const connect = (await import('@/app/api/zoom/connect/route')).GET
const callback = (await import('@/app/api/zoom/callback/route')).GET
const notify = (await import('@/app/api/zoom/webhook/route')).POST

const SETTINGS = '/app/settings/integrations'
const basic = `Basic ${Buffer.from('cid:shh').toString('base64')}`
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

describe.skipIf(!DB_URL)('zoom', () => {
  let sql: postgres.Sql
  let ada: { id: string; email: string }
  const zoom = vi.fn<(url: URL, init: RequestInit) => Response>()
  /** The requests Zoom got, as "POST /oauth/token". */
  const asked = () => zoom.mock.calls.map(([url, init]) => `${init.method ?? 'GET'} ${url.pathname}`)
  const sent = (n: number) => zoom.mock.calls[n][1]
  const goesTo = async (page: Promise<unknown>) => { try { await page } catch (e) { return (e as Error).message.replace(/^to /, '') } throw new Error('It stayed') }
  let tokens = 0
  const newTokens = () => json({ access_token: `access-${++tokens}`, refresh_token: `refresh-${tokens}`, expires_in: 3600 })

  beforeAll(async () => {
    process.env.DATABASE_URL = DB_URL!
    sql = postgres(DB_URL!, { max: 1, onnotice: () => {} })
    await resetDatabase(sql)
    ada = { id: await createUser(sql, 'ada@example.com', 'Ada'), email: 'ada@example.com' }
    signedIn.user = ada
  })
  afterAll(async () => {
    await (adminDb() as unknown as { $client: postgres.Sql }).$client.end()
    await sql?.end()
  })
  beforeEach(() => {
    tokens = 0
    process.env.ZOOM_TESTERS = 'reviewer@example.com, Ada@example.com'
    vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => zoom(new URL(url), init))
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })
  afterEach(async () => {
    vi.unstubAllGlobals()
    vi.mocked(console.error).mockRestore()
    zoom.mockReset()
    jar.clear()
    delete process.env.ZOOM_TESTERS
    delete process.env.ZOOM_OPEN
    await sql`DELETE FROM public.zoom_connections`
  })

  /** Goes through connecting, as someone who presses Connect Zoom and then Allow. */
  async function connectAda() {
    const authorize = new URL(await goesTo(connect()))
    zoom.mockReturnValueOnce(newTokens()).mockReturnValueOnce(json({ id: 'zu-ada', email: 'ada@zoom.example' }))
    const back = await goesTo(callback(new Request(`https://www.schedulefa.st/api/zoom/callback?code=c0de&state=${authorize.searchParams.get('state')}`)))
    return { authorize, back }
  }

  it('is only for listed people until it opens, and whoever already has it', async () => {
    expect(await zoomForHost(ada)).toEqual({ available: true, connected: false })
    delete process.env.ZOOM_TESTERS
    expect(await zoomForHost(ada)).toEqual({ available: false, connected: false })
    expect(await goesTo(connect())).toBe(`${SETTINGS}?zoom=not_configured`)
    process.env.ZOOM_OPEN = 'true'
    expect((await zoomForHost(ada)).available).toBe(true)
    await connectAda()
    delete process.env.ZOOM_OPEN
    expect(await zoomForHost(ada)).toEqual({ available: true, connected: true })
  })

  it('connects with a one-time code, and keeps the tokens sealed', async () => {
    const { authorize, back } = await connectAda()
    expect(authorize.origin + authorize.pathname).toBe('https://zoom.us/oauth/authorize')
    expect(Object.fromEntries(authorize.searchParams)).toMatchObject({ response_type: 'code', client_id: 'cid', code_challenge_method: 'S256', redirect_uri: expect.stringMatching(/\/api\/zoom\/callback$/) })
    expect(back).toBe(`${SETTINGS}?zoom=connected`)
    expect(asked()).toEqual(['POST /oauth/token', 'GET /v2/users/me'])
    expect(sent(0).headers).toMatchObject({ authorization: basic })
    const body = Object.fromEntries(sent(0).body as URLSearchParams)
    expect(body).toMatchObject({ grant_type: 'authorization_code', code: 'c0de', redirect_uri: authorize.searchParams.get('redirect_uri') })
    // The proof matches the challenge Zoom was shown first.
    expect(createHash('sha256').update(body.code_verifier).digest('base64url')).toBe(authorize.searchParams.get('code_challenge'))
    expect(await getZoomConnection(ada.id)).toMatchObject({ zoomUserId: 'zu-ada', zoomEmail: 'ada@zoom.example', status: 'active' })
    const [row] = await sql`SELECT * FROM public.zoom_tokens WHERE user_id = ${ada.id}`
    expect(JSON.stringify(row)).not.toMatch(/access-1|refresh-1/)
  })

  it('refuses an answer this browser didn’t ask for, and copes with a no', async () => {
    const back = (query: string) => goesTo(callback(new Request(`https://www.schedulefa.st/api/zoom/callback?${query}`)))
    expect(await back('code=c0de&state=made-up')).toBe(`${SETTINGS}?zoom=expired`)
    await goesTo(connect())
    expect(await back('code=c0de&state=made-up')).toBe(`${SETTINGS}?zoom=expired`)
    await goesTo(connect())
    expect(await back('error=access_denied')).toBe(`${SETTINGS}?zoom=denied`)
    expect(zoom).not.toHaveBeenCalled()
  })

  it('makes, moves and deletes a meeting', async () => {
    await connectAda()
    zoom.mockClear()
    const call = { topic: 'Intro with Gus', start: new Date('2031-06-04T10:00:00.000Z'), durationMinutes: 30, timeZone: 'America/New_York' }
    zoom.mockReturnValueOnce(json({ id: 98765432101, join_url: 'https://us02web.zoom.us/j/98765432101?pwd=x' }, 201))
    expect(await createZoomMeeting(ada.id, call)).toEqual({ id: '98765432101', joinUrl: 'https://us02web.zoom.us/j/98765432101?pwd=x' })
    zoom.mockReturnValueOnce(new Response(null, { status: 204 }))
    expect(await updateZoomMeeting(ada.id, '98765432101', { ...call, start: new Date('2031-06-05T12:30:00.000Z') })).toBe(true)
    zoom.mockReturnValueOnce(new Response(null, { status: 204 }))
    await deleteZoomMeeting(ada.id, '98765432101')
    expect(asked()).toEqual(['POST /v2/users/me/meetings', 'PATCH /v2/meetings/98765432101', 'DELETE /v2/meetings/98765432101'])
    expect(sent(0).headers).toMatchObject({ authorization: 'Bearer access-1' })
    expect(JSON.parse(sent(0).body as string)).toEqual({ topic: 'Intro with Gus', type: 2, start_time: '2031-06-04T10:00:00Z', duration: 30, timezone: 'America/New_York', settings: { join_before_host: false, waiting_room: true } })
    expect(JSON.parse(sent(1).body as string)).toMatchObject({ start_time: '2031-06-05T12:30:00Z', duration: 30 })
  })

  it('says when a meeting is gone from Zoom', async () => {
    await connectAda()
    zoom.mockImplementation(() => json({ code: 3001, message: 'Meeting does not exist.' }, 404))
    expect(await updateZoomMeeting(ada.id, '1', { topic: 'x', start: new Date(), durationMinutes: 15, timeZone: 'UTC' })).toBe(false)
    await expect(deleteZoomMeeting(ada.id, '1')).resolves.toBeUndefined()
  })

  it('renews access once it runs out, keeping the newest refresh token', async () => {
    await connectAda()
    await sql`UPDATE public.zoom_tokens SET access_expires_at = now()`
    zoom.mockClear()
    zoom.mockImplementation((url) => url.pathname === '/oauth/token' ? newTokens() : new Response(null, { status: 204 }))
    // Two at once: Zoom only takes a refresh token once, so there must be a single renewal.
    await Promise.all([deleteZoomMeeting(ada.id, '1'), deleteZoomMeeting(ada.id, '2')])
    expect(asked().filter((a) => a === 'POST /oauth/token')).toHaveLength(1)
    expect(Object.fromEntries(zoom.mock.calls[0][1].body as URLSearchParams)).toEqual({ grant_type: 'refresh_token', refresh_token: 'refresh-1' })
    await sql`UPDATE public.zoom_tokens SET access_expires_at = now()`
    zoom.mockClear()
    await deleteZoomMeeting(ada.id, '3')
    expect(Object.fromEntries(zoom.mock.calls[0][1].body as URLSearchParams)).toEqual({ grant_type: 'refresh_token', refresh_token: 'refresh-2' })
  })

  it('asks to be reconnected when Zoom ends our access', async () => {
    await connectAda()
    await sql`UPDATE public.zoom_tokens SET access_expires_at = now()`
    zoom.mockReturnValueOnce(json({ reason: 'Invalid Token!', error: 'invalid_grant' }, 400))
    await expect(deleteZoomMeeting(ada.id, '1')).rejects.toThrow('Invalid Token!')
    expect(await getZoomConnection(ada.id)).toMatchObject({ status: 'needs_reconnect' })
    expect(await zoomForHost(ada)).toEqual({ available: true, connected: false })
    await connectAda()
    expect(await getZoomConnection(ada.id)).toMatchObject({ status: 'active', lastError: null })
  })

  it('forgets everything when they disconnect here, or remove us in Zoom', async () => {
    const left = async () => (await sql`SELECT (SELECT count(*) FROM public.zoom_connections)::int + (SELECT count(*) FROM public.zoom_tokens)::int AS n`)[0].n
    await connectAda()
    expect(await left()).toBe(2)
    zoom.mockClear()
    zoom.mockReturnValueOnce(json({ status: 'success' }))
    await disconnectZoom(ada.id)
    expect(asked()).toEqual(['POST /oauth/revoke'])
    expect(await left()).toBe(0)

    await connectAda()
    const post = (event: object, secret = 'webhook-token') => {
      const body = JSON.stringify(event)
      const at = String(Date.now())
      return notify(new Request('https://www.schedulefa.st/api/zoom/webhook', { method: 'POST', body, headers: { 'x-zm-request-timestamp': at, 'x-zm-signature': zoomSignature(secret, at, body) } }))
    }
    const removed = { event: 'app_deauthorized', payload: { account_id: 'acc', user_id: 'zu-ada', client_id: 'cid' } }
    expect((await post(removed, 'someone-else')).status).toBe(401)
    expect((await post({ ...removed, payload: { user_id: 'zu-other' } })).status).toBe(200)
    expect(await left()).toBe(2)
    expect((await post(removed)).status).toBe(200)
    expect(await left()).toBe(0)
  })
})
