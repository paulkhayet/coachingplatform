import postgres from 'postgres'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { adminDb } from '@/db/server'
import type { EmailMessage } from '@/lib/booking/emails'
import { DB_URL, resetDatabase } from './helpers'

// Hearing about failures, and not too often (D-143), counted in a real database. What an alert says is in alerts.test.ts.

const outside = vi.hoisted(() => {
  process.env.GOOGLE_TOKEN_ENCRYPTION_KEY = 'A'.repeat(43) + '='
  process.env.CRON_SECRET = 'cron'
  return { deliverEmail: vi.fn(async (..._args: unknown[]) => 'sent'), waiting: [] as Promise<unknown>[], jobs: vi.fn(async () => ({})) }
})
vi.mock('@/lib/email/server', () => ({ isEmailConfigured: true, sendEmail: vi.fn(), deliverEmail: outside.deliverEmail }))
vi.mock('next/server', () => ({ after: (work: () => Promise<unknown>) => { outside.waiting.push(work()) } }))
vi.mock('@/lib/booking/server', () => ({ expireOldHolds: outside.jobs, retryCalendarChanges: outside.jobs, retryZoomChanges: outside.jobs, sendAutoEmails: outside.jobs, sendDueReminders: outside.jobs, sendUnsentEmails: outside.jobs, tellLapsedRequests: outside.jobs }))
vi.mock('@/lib/webhooks/server', () => ({ sendWebhooks: outside.jobs }))

const { KEEPS_FAILING, report, reportUncaught } = await import('@/lib/report')
const health = (await import('@/app/api/health/route')).GET
const crash = (await import('@/app/api/problem/route')).POST
const job = (await import('@/app/api/cron/reminders/route')).GET

describe.skipIf(!DB_URL)('alerts', () => {
  let sql: postgres.Sql
  const settle = async () => { await Promise.all(outside.waiting.splice(0)) }
  const alerts = () => outside.deliverEmail.mock.calls.map(([, email]) => (email as EmailMessage).subject.replace('Something failed: ', ''))
  const fail = async (what: string, n = 1, options?: { times: number }) => { for (let i = 0; i < n; i++) { report(what, new Error('no'), options); await settle() } }

  beforeAll(async () => {
    process.env.DATABASE_URL = DB_URL!
    sql = postgres(DB_URL!, { max: 1, onnotice: () => {} })
    await resetDatabase(sql)
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })
  afterAll(async () => {
    vi.mocked(console.error).mockRestore()
    await (adminDb() as unknown as { $client: postgres.Sql }).$client.end()
    await sql?.end()
  })
  beforeEach(async () => {
    process.env.ALERTS = 'on'
    outside.deliverEmail.mockReset().mockResolvedValue('sent')
    outside.jobs.mockReset().mockResolvedValue({})
    await sql`DELETE FROM public.rate_limits`
  })
  afterEach(() => { delete process.env.ALERTS; delete process.env.VERCEL_ENV; delete process.env.ALERT_EMAIL })

  it('sends one email for a problem, however often it happens, and another once six hours are up', async () => {
    await fail('Booking failed', 5)
    await fail('Refund failed')
    expect(alerts()).toEqual(['Booking failed', 'Refund failed'])
    await sql`UPDATE public.rate_limits SET resets_at = now() - interval '1 second' WHERE key LIKE 'sameProblem:%'`
    await fail('Booking failed')
    expect(alerts()).toHaveLength(3)
  })

  it('sends one when it happens to many people at the same moment', async () => {
    for (let i = 0; i < 12; i++) report('Booking failed', new Error('no'))
    await settle()
    expect(alerts()).toEqual(['Booking failed'])
  })

  it('waits for the third time when we keep trying by ourselves', async () => {
    await fail('Zoom failed', 2, KEEPS_FAILING)
    expect(alerts()).toEqual([])
    await fail('Zoom failed', 3, KEEPS_FAILING)
    expect(alerts()).toEqual(['Zoom failed'])
    expect((outside.deliverEmail.mock.calls[0][1] as EmailMessage).text).toContain('failed 3 times')
  })

  it('stops at twenty a day, and says so in the last', async () => {
    for (let i = 0; i < 24; i++) await fail(`Problem ${String.fromCharCode(97 + i)}`)
    const sent = outside.deliverEmail.mock.calls.map(([, email]) => (email as EmailMessage).text.includes('last alert today'))
    expect(sent).toEqual([...Array(19).fill(false), true])
  })

  it('goes to us, or whoever is named instead', async () => {
    await fail('One')
    process.env.ALERT_EMAIL = 'ops@example.com'
    await fail('Two')
    expect(outside.deliverEmail.mock.calls.map((call) => call[0])).toEqual([(await import('@/lib/site')).CONTACT_EMAIL, 'ops@example.com'])
  })

  it('only happens on the live site, and never gets in the way', async () => {
    delete process.env.ALERTS
    await fail('Quiet')
    process.env.VERCEL_ENV = 'preview'
    await fail('Quiet')
    expect(alerts()).toEqual([])
    expect(console.error).toHaveBeenCalledWith('Quiet', expect.any(Error))
    process.env.VERCEL_ENV = 'production'
    outside.deliverEmail.mockRejectedValue(new Error('Resend is down'))
    await expect(fail('Loud')).resolves.toBeUndefined()
    expect(alerts()).toEqual(['Loud'])
  })

  it('still says something when the database can’t count', async () => {
    await sql`ALTER TABLE public.rate_limits RENAME TO rate_limits_gone`
    try {
      for (const what of ['a', 'a', 'b', 'c', 'b', 'd', 'e']) await fail(`Broken ${what}`)
      await fail('Zoom failed', 3, KEEPS_FAILING)
      expect(alerts()).toEqual(['Broken a', 'Broken b', 'Broken c'])
      expect(new Set(outside.deliverEmail.mock.calls.map(([, , options]) => (options as { idempotencyKey: string }).idempotencyKey)).size).toBe(3)
    } finally {
      await sql`ALTER TABLE public.rate_limits_gone RENAME TO rate_limits`
    }
  })

  it('hears about what nothing caught, by the kind of page', async () => {
    await reportUncaught(Object.assign(new Error('x is undefined'), { digest: '99' }), { routePath: '/m/[token]', routeType: 'render' })
    const text = (outside.deliverEmail.mock.calls[0][1] as EmailMessage).text
    expect(text).toContain('A page failed to load')
    expect(text).toContain('Where: /m/[token]')
    expect(text).toContain('Reference: 99')
  })

  describe('crashes in a browser', () => {
    const tell = (body: unknown, headers: Record<string, string> = {}) => crash(new Request('https://example.com/api/problem', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers: { 'sec-fetch-site': 'same-origin', 'x-vercel-forwarded-for': '203.0.113.7', ...headers } }))
    it('are passed on without the address they happened at', async () => {
      expect((await tell({ message: 'TypeError: x of gus@example.com', path: '/m/secret-token' })).status).toBe(204)
      const text = (outside.deliverEmail.mock.calls[0][1] as EmailMessage).text
      expect(text).toContain('Where: /m/[token]')
      expect(text).not.toMatch(/secret-token|gus@/)
    })
    it('can’t be used to flood us', async () => {
      for (const bad of ['nonsense', '{}', { message: 1, path: 2 }, { message: 'x'.repeat(3000), path: '/' }]) expect((await tell(bad)).status).toBe(204)
      await tell({ message: 'From elsewhere', path: '/' }, { 'sec-fetch-site': 'cross-site' })
      expect(alerts()).toEqual([])
      const word = (i: number) => String.fromCharCode(97 + i)
      for (let i = 0; i < 6; i++) await tell({ message: `One visitor ${word(i)}`, path: '/' })
      expect(alerts()).toHaveLength(3)
      for (let i = 0; i < 6; i++) await tell({ message: `Another ${word(i)}`, path: '/' }, { 'x-vercel-forwarded-for': `198.51.100.${i}` })
      expect(alerts()).toHaveLength(5)
    })
  })

  describe('the health check', () => {
    const run = () => job(new Request('https://example.com', { headers: { authorization: 'Bearer cron' } }))
    const ask = async () => { const res = await health(); return [res.status, await res.json()] }
    it('is well while the job runs, and says when it has stopped', async () => {
      expect(await ask()).toEqual([503, { ok: false, wrong: ['schedule'] }])
      expect((await run()).status).toBe(200)
      expect(await ask()).toEqual([200, { ok: true }])
      await sql`UPDATE public.rate_limits SET resets_at = now() - interval '1 minute'`
      expect(await ask()).toEqual([503, { ok: false, wrong: ['schedule'] }])
    })
    it('tells a job that failed from one that never came', async () => {
      outside.jobs.mockRejectedValueOnce(new Error('no'))
      expect((await run()).status).toBe(500)
      await settle()
      expect(alerts()).toEqual(['Scheduled job failed: unsent emails'])
      expect(await ask()).toEqual([200, { ok: true }])
    })
    it('says when the database is gone', async () => {
      await sql`ALTER TABLE public.rate_limits RENAME TO rate_limits_gone`
      try {
        expect(await ask()).toEqual([503, { ok: false, wrong: ['database'] }])
      } finally {
        await sql`ALTER TABLE public.rate_limits_gone RENAME TO rate_limits`
      }
    })
  })
})
