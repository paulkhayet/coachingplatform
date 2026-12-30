import 'server-only'
import type { Booking } from '@/db/schema'
import type { EmailMessage } from '@/lib/booking/emails'
import { CONTACT_EMAIL, EMAIL_SENDER } from '@/lib/site'
import { keepUnsent } from './unsent'

// App emails through Resend's API (D-052, D-056), from the verified schedulefa.st domain.
// Without RESEND_API_KEY (e.g. a fresh local setup) emails are skipped and logged instead.

const apiKey = process.env.RESEND_API_KEY ?? ''
const FROM = `schedulefa.st <${EMAIL_SENDER}>`

export const isEmailConfigured = Boolean(apiKey)

/** refused: this email will never be accepted (e.g. a bad address). failed: it might be, later. */
export type Delivery = 'sent' | 'refused' | 'failed'

const TRIES = 3

/** Sends one email, trying again if Resend is busy or briefly down (D-079). Never throws. */
export async function deliverEmail(to: string, message: EmailMessage, opts: { replyTo?: string | null; idempotencyKey?: string } = {}): Promise<Delivery> {
  if (!apiKey) {
    console.info(`[email skipped: RESEND_API_KEY not set] to=${to} subject="${message.subject}"`)
    return 'failed'
  }
  for (let attempt = 1; ; attempt++) {
    let wait = 500 * 2 ** (attempt - 1)
    // Without a key a repeat could arrive twice, so only repeat when we know nothing was sent.
    let repeatable = Boolean(opts.idempotencyKey)
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${apiKey}`,
          'content-type': 'application/json',
          // Resend drops a repeat with the same key, so a retried job can't email twice.
          ...(opts.idempotencyKey ? { 'idempotency-key': opts.idempotencyKey } : {}),
        },
        body: JSON.stringify({ from: FROM, to: [to], subject: message.subject, html: message.html, text: message.text,
          // Somebody always gets the reply (D-148).
          reply_to: opts.replyTo || CONTACT_EMAIL,
          ...(message.headers ? { headers: message.headers } : {}),
          ...(message.attachments?.length ? { attachments: message.attachments.map((a) => ({ filename: a.filename, content: Buffer.from(a.content).toString('base64'), content_type: a.contentType })) } : {}) }),
        signal: AbortSignal.timeout(10_000),
      })
      if (res.ok) return 'sent'
      const answer = await res.text().catch(() => '')
      console.error(`Resend rejected an email (${res.status}): ${answer}`)
      if (res.status === 429) {
        // Our plan's limit for the day or month. A few seconds won't change that.
        if (answer.includes('quota_exceeded')) return 'failed'
        repeatable = true
        const after = Number(res.headers.get('retry-after'))
        if (after > 0) wait = Math.min(after * 1000, 3000)
      } else if (res.status < 500) {
        // 401 and 403 are our own setup (key, domain), which can be put right.
        return res.status === 401 || res.status === 403 ? 'failed' : 'refused'
      }
    } catch (error) {
      console.error('Sending email failed', error)
    }
    if (!repeatable || attempt === TRIES) return 'failed'
    await new Promise((resolve) => setTimeout(resolve, wait))
  }
}

/**
 * Sends one email, and says whether it went. Give the `booking` it's about, and one that can't be sent now is kept
 * and tried again later (D-123), unless the booking has changed by then. Never throws.
 */
export async function sendEmail(to: string, message: EmailMessage, { booking, ...opts }: Parameters<typeof deliverEmail>[2] & { booking?: Booking } = {}): Promise<boolean> {
  const delivery = await deliverEmail(to, message, opts)
  if (delivery === 'failed' && apiKey && booking && opts.idempotencyKey) await keepUnsent(to, message, { key: opts.idempotencyKey, replyTo: opts.replyTo, booking })
  return delivery === 'sent'
}
