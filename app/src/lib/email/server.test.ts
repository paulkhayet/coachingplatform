import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.hoisted(() => { process.env.RESEND_API_KEY = 'test-key' })
import type { Booking } from '@/db/schema'
import { CONTACT_EMAIL, EMAIL_SENDER } from '@/lib/site'
import { deliverEmail, sendEmail } from './server'

const keepUnsent = vi.hoisted(() => vi.fn())
vi.mock('./unsent', () => ({ keepUnsent }))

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

  it('comes from an address people can write to, and a reply always reaches somebody (D-148)', async () => {
    answers(200, 200)
    await deliver({ replyTo: 'ana@example.com' })
    await deliver({ replyTo: null })
    const sent = resend.mock.calls.map(([, init]) => JSON.parse(String(init?.body)))
    expect(sent.map((email) => email.reply_to)).toEqual(['ana@example.com', CONTACT_EMAIL])
    expect(sent[0].from).toBe(`schedulefa.st <${EMAIL_SENDER}>`)
    expect(EMAIL_SENDER).not.toMatch(/no-?reply/)
  })

  it('gives up after three tries, so it can be tried later', async () => {
    answers(500, 500, 500)
    expect(await deliver({ idempotencyKey: 'k' })).toBe('failed')
    expect(resend).toHaveBeenCalledTimes(3)
  })

  it('doesn’t keep trying once our plan’s limit is reached (D-123)', async () => {
    resend.mockResolvedValueOnce(new Response('{"statusCode":429,"name":"daily_quota_exceeded"}', { status: 429 }))
    expect(await deliver({ idempotencyKey: 'k' })).toBe('failed')
    expect(resend).toHaveBeenCalledTimes(1)
  })

  it('keeps an email about a booking for later, but only if it could still be sent (D-123)', async () => {
    const booking = { id: 'b1' } as Booking
    const send = async (statuses: number[], opts?: Parameters<typeof sendEmail>[2]) => {
      keepUnsent.mockClear()
      answers(...statuses)
      const sent = sendEmail('jo@example.com', message, opts)
      await vi.runAllTimersAsync()
      return sent
    }
    expect(await send([500, 500, 500], { idempotencyKey: 'k', replyTo: 'host@example.com', booking })).toBe(false)
    expect(keepUnsent).toHaveBeenCalledExactlyOnceWith('jo@example.com', message, { key: 'k', replyTo: 'host@example.com', booking })
    expect(await send([200], { idempotencyKey: 'k', booking })).toBe(true)
    expect(keepUnsent).not.toHaveBeenCalled()
    expect(await send([422], { idempotencyKey: 'k', booking })).toBe(false)
    expect(keepUnsent).not.toHaveBeenCalled()
    expect(await send([500, 500, 500], { idempotencyKey: 'k' })).toBe(false)
    expect(keepUnsent).not.toHaveBeenCalled()
  })

  it('doesn’t risk sending twice when there’s no key to stop it', async () => {
    answers(500)
    expect(await deliver()).toBe('failed')
    expect(resend).toHaveBeenCalledTimes(1)
    // Being told to slow down means it wasn't sent.
    answers(429, 200)
    expect(await deliver()).toBe('sent')
  })

  it('sends calendar files with it (D-087)', async () => {
    answers(200)
    vi.useRealTimers()
    expect(await deliverEmail('jo@example.com', { ...message, attachments: [{ filename: 'invite.ics', content: 'BEGIN:VCALENDAR é', contentType: 'text/calendar; method=REQUEST' }] })).toBe('sent')
    const [attachment] = JSON.parse(resend.mock.lastCall![1]!.body as string).attachments
    expect(attachment).toMatchObject({ filename: 'invite.ics', content_type: 'text/calendar; method=REQUEST' })
    expect(Buffer.from(attachment.content, 'base64').toString('utf8')).toBe('BEGIN:VCALENDAR é')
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
