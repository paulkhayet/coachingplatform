import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.hoisted(() => { process.env.RESEND_API_KEY = 'test-key' })
import { deliverEmail, sendEmail } from './server'

const message = { subject: 'Hi', text: 'Hi', html: '<p>Hi</p>' }
const resend = vi.fn<typeof fetch>()
const answers = (...statuses: number[]) => { for (const status of statuses) resend.mockResolvedValueOnce(new Response('{}', { status })) }
const deliver = async (opts?: Parameters<typeof deliverEmail>[2]) => {
  const result = deliverEmail('jo@example.com', message, opts)
  await vi.runAllTimersAsync()
  return result
}

describe('sending email (D-079)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    resend.mockReset()
    vi.stubGlobal('fetch', resend)
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('tries again when Resend is busy or down', async () => {
    answers(429, 503, 200)
    expect(await deliver({ idempotencyKey: 'k' })).toBe('sent')
    expect(resend).toHaveBeenCalledTimes(3)
    resend.mockRejectedValueOnce(new Error('offline'))
    answers(200)
    expect(await deliver({ idempotencyKey: 'k' })).toBe('sent')
  })

  it('gives up after three tries, so it can be tried later', async () => {
    answers(500, 500, 500)
    expect(await deliver({ idempotencyKey: 'k' })).toBe('failed')
    expect(resend).toHaveBeenCalledTimes(3)
  })

  it('doesn’t risk sending twice when there’s no key to stop it', async () => {
    answers(500)
    expect(await deliver()).toBe('failed')
    expect(resend).toHaveBeenCalledTimes(1)
    // Being told to slow down means it wasn't sent.
    answers(429, 200)
    expect(await deliver()).toBe('sent')
  })

  it('knows an email that will never be accepted from a problem of ours', async () => {
    answers(422)
    expect(await deliver({ idempotencyKey: 'k' })).toBe('refused')
    answers(403)
    expect(await deliver({ idempotencyKey: 'k' })).toBe('failed')
    expect(resend).toHaveBeenCalledTimes(2)
    answers(422)
    expect(await sendEmail('jo@example.com', message)).toBe(false)
  })
})
