import { z } from 'zod'
import { zonedParts, zonedTime } from '@/lib/zoned-time'
import { EMAIL_MOMENTS, MAX_BODY, MAX_SUBJECT } from './auto-emails'
import { automaticEmail, guestReminder, type CallDetails, type EmailMessage } from './emails'
import { cancelOnlyFor, guestMeetingDetail } from './meeting'
import { MAX_REMINDER_NOTE } from './reminders'
import { LOCATION_TYPES, MAX_CANCEL_POLICY } from './schemas'

// What a reminder looks like before anyone has booked (D-141), from what's typed in the event type form right now.
// The preview and the test email are both made here, with the email guests really get, so neither can say something
// a guest's own reminder wouldn't. Safe to use in the browser.

/** How a business's emails look, whichever event type they're about. */
export interface SenderLook {
  businessName: string
  logoUrl: string | null
  photoUrl: string | null
  color: string | null
  hideBranding: boolean
  timeZone: string
}

export const sampleSchema = z.object({
  title: z.string().trim().min(1).max(80),
  hosts: z.string().trim().min(1).max(500),
  minutes: z.number().int().min(5).max(480),
  /** Guests choose from several lengths, so the email says which. */
  severalLengths: z.boolean(),
  locationType: z.enum(LOCATION_TYPES.map((l) => l.value)),
  locationDetail: z.string().trim().max(500),
  /** Whoever hosts has connected what makes the link, for Zoom and Google Meet. */
  makesLink: z.boolean(),
  group: z.boolean(),
  needsApproval: z.boolean(),
  /** As typed. */
  price: z.string().max(20),
  note: z.string().max(MAX_REMINDER_NOTE),
  cancelPolicy: z.string().max(MAX_CANCEL_POLICY),
})
export type ReminderSample = z.infer<typeof sampleSchema>

export const SAMPLE_GUEST = 'Sam Rivera'
const LINKS: Partial<Record<ReminderSample['locationType'], string>> = {
  google_meet: 'https://meet.google.com/abc-defg-hij',
  zoom: 'https://zoom.us/j/5551234567',
}

const DAY = 86_400_000

/** 10 AM on the next weekday that's at least a day away. */
export function sampleStart(now: Date, timeZone: string) {
  for (let day = now.getTime() + DAY; ; day += DAY) {
    const p = zonedParts(new Date(day), timeZone)
    const weekday = new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay()
    if (weekday !== 0 && weekday !== 6) return zonedTime(p.year, p.month, p.day, 10 * 60, timeZone)
  }
}

function paidLine(price: string) {
  const amount = Number(price.replace(/[$,\s]/g, ''))
  if (!(amount > 0)) return undefined
  return `${new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: Number.isInteger(amount) ? 0 : 2 }).format(amount)} paid`
}

interface SampleOptions { now?: Date; /** Where its button goes. */ manageUrl: string; /** To be sent, so it says it's a test. */ test?: boolean }

const TEST = 'This is a test you sent yourself, so its links don’t lead to a real booking.'
const asTest = (email: EmailMessage): EmailMessage => ({ ...email, subject: `Test: ${email.subject}` })

function sampleCall(look: SenderLook, s: ReminderSample, { now = new Date(), manageUrl }: SampleOptions): CallDetails {
  const start = sampleStart(now, look.timeZone)
  return {
    ...look,
    title: s.title,
    hostName: s.hosts,
    guestName: SAMPLE_GUEST,
    start,
    end: new Date(start.getTime() + s.minutes * 60_000),
    lengthMinutes: s.severalLengths ? s.minutes : undefined,
    location: guestMeetingDetail({ locationType: s.locationType, locationDetail: LINKS[s.locationType] ? (s.makesLink ? LINKS[s.locationType]! : null) : s.locationDetail || null }, s.hosts),
    manageUrl,
    cancelOnly: cancelOnlyFor({ sessionId: s.group ? 'sample' : null, needsApproval: s.needsApproval }),
    paymentLine: paidLine(s.price),
    cancelPolicy: s.cancelPolicy,
  }
}

export function sampleReminder(look: SenderLook, s: ReminderSample, o: SampleOptions): EmailMessage {
  const email = guestReminder(sampleCall(look, s, o), s.note, o.test ? TEST : undefined)
  return o.test ? asTest(email) : email
}

export const sampleEmailSchema = z.object({ on: z.enum(EMAIL_MOMENTS.map((m) => m.value)), subject: z.string().max(MAX_SUBJECT), body: z.string().max(MAX_BODY), again: z.boolean() })

/** One of the emails an event type sends by itself (D-158). */
export function sampleAutomatic(look: SenderLook, s: ReminderSample, email: z.infer<typeof sampleEmailSchema>, o: SampleOptions): EmailMessage {
  const { headers: _headers, ...message } = automaticEmail(sampleCall(look, s, o), { ...email, subject: email.subject.trim() || 'No subject yet' }, { book: o.manageUrl, stop: { url: o.manageUrl, post: '' } }, o.test ? TEST : undefined)
  return o.test ? asTest(message) : message
}
