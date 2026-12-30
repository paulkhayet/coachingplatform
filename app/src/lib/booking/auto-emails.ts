import { z } from 'zod'
import { REMINDER_TIMES, reminderLabel } from './reminders'

// Emails an event type sends its guests by itself, in the host's own words (D-158). Reminders (D-104) are apart from
// these and go on as they were. Safe to use in the browser.

export const MAX_AUTO_EMAILS = 10
export const MAX_SUBJECT = 150
export const MAX_BODY = 2000

export const EMAIL_MOMENTS = [
  { value: 'booked', label: 'They book', when: 'they book' },
  { value: 'before', label: 'It starts', when: 'it starts' },
  { value: 'after', label: 'It’s over', when: 'it’s over' },
  { value: 'cancelled', label: 'It’s cancelled', when: 'it’s cancelled' },
  { value: 'no_show', label: 'They don’t show up', when: 'they don’t show up' },
] as const
export type EmailMoment = (typeof EMAIL_MOMENTS)[number]['value']

export interface AutoEmail {
  id: string
  on: EmailMoment
  /** How long after that, or for `before`, how long ahead of it. */
  minutes: number
  subject: string
  body: string
  /** Ends with a button to book again, and isn't sent to someone who already has. */
  again: boolean
  /** Milliseconds. Only what happens from then on sends it, so turning one on never writes to people from last month. */
  since: number
}

/** About a meeting that's over or off. Guests can stop these, unlike the ones about a booking they still have. */
export const isFollowUp = (on: EmailMoment) => on === 'after' || on === 'cancelled' || on === 'no_show'

/** What hosts choose from, for everything but `before`, which has the reminders' times. */
export const EMAIL_DELAYS = [0, 30, 60, 120, 240, 1440, 2880, 4320, 10_080, 20_160, 43_200]
export const delaysFor = (on: EmailMoment) => (on === 'before' ? REMINDER_TIMES : EMAIL_DELAYS)

const autoEmail = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,40}$/),
  on: z.enum(EMAIL_MOMENTS.map((m) => m.value)),
  minutes: z.number().int().min(0).max(43_200),
  subject: z.string().trim().min(1, 'Each email needs a subject').max(MAX_SUBJECT, `Keep each subject under ${MAX_SUBJECT} characters`),
  body: z.string().trim().min(1, 'Each email needs a message').max(MAX_BODY, `Keep each message under ${MAX_BODY} characters`),
  again: z.boolean(),
})

/** As the form sends them. When each one starts counting is the server's to say. */
export const autoEmailsSchema = z.array(autoEmail).max(MAX_AUTO_EMAILS, `Send at most ${MAX_AUTO_EMAILS} different emails`)
  .refine((all) => new Set(all.map((e) => e.id)).size === all.length, 'Something’s wrong with these emails. Remove one, then add it again.')
  .refine((all) => all.every((e) => e.on !== 'before' || e.minutes >= 30), 'Send emails at least 30 minutes before it starts')

/** One that's saved. Null if it isn't something we can send. */
export const parseAutoEmail = (raw: unknown): AutoEmail | null => autoEmail.extend({ since: z.number() }).safeParse(raw).data ?? null

/** Changing the words keeps an email going as it was. A new one, or one that goes at another moment, starts from now. */
export function withSince(emails: z.infer<typeof autoEmailsSchema>, before: readonly AutoEmail[], now = Date.now()): AutoEmail[] {
  return emails.map((e) => {
    const same = before.find((b) => b.id === e.id && b.on === e.on && b.minutes === e.minutes)
    return { ...e, since: same?.since ?? now }
  })
}

/** Ones to start from. None is on until the host adds it. */
export const READY_EMAILS: { name: string; hint: string; email: Omit<AutoEmail, 'id' | 'since'> }[] = [
  { name: 'Thank-you', hint: 'An hour after it’s over', email: { on: 'after', minutes: 60, again: false, subject: 'Thank you, {name}', body: 'Hi {name},\n\nThank you for coming to {event}. If a question comes up later, just reply to this email.\n\n{host}' } },
  { name: 'Book again', hint: 'Two weeks after it’s over', email: { on: 'after', minutes: 20_160, again: true, subject: 'Time for another {event}?', body: 'Hi {name},\n\nIt’s been a while since we met. If you’d like to meet again, pick any time that suits you.\n\n{host}' } },
  { name: 'Sorry we missed you', hint: 'Half an hour after you mark a no-show', email: { on: 'no_show', minutes: 30, again: true, subject: 'Sorry we missed you, {name}', body: 'Hi {name},\n\nWe had {event} planned, but it looks like you couldn’t make it. That’s fine: pick another time whenever you like.\n\n{host}' } },
  { name: 'After a cancellation', hint: 'A day after it’s cancelled', email: { on: 'cancelled', minutes: 1440, again: true, subject: 'Find another time for {event}?', body: 'Hi {name},\n\nYour {event} was cancelled. If you’d still like to meet, pick another time that suits you.\n\n{host}' } },
  { name: 'Welcome', hint: 'As soon as they’ve booked', email: { on: 'booked', minutes: 0, again: false, subject: 'Before we meet', body: 'Hi {name},\n\nThanks for booking {event}. Here’s how to get ready:\n\n{host}' } },
  { name: 'Get ready', hint: 'Two days before it starts', email: { on: 'before', minutes: 2880, again: false, subject: 'Getting ready for {event}', body: 'Hi {name},\n\nWe’re meeting soon. Before then, please have a look at this:\n\n{host}' } },
]

/** Puts the real names in. Anything else in braces stays as it was typed. */
export function fillIn(text: string, d: { guestName: string; title: string; hostName: string; businessName: string }) {
  const words: Record<string, string> = { name: d.guestName.split(' ')[0], event: d.title, host: d.hostName, business: d.businessName }
  return text.replace(/\{(\w+)\}/g, (typed, word: string) => (Object.hasOwn(words, word.toLowerCase()) ? words[word.toLowerCase()] : typed))
}

/** "1 hour after it's over", "Right after they book" */
export function whenLabel({ on, minutes }: Pick<AutoEmail, 'on' | 'minutes'>) {
  const { when } = EMAIL_MOMENTS.find((m) => m.value === on)!
  return on === 'before' ? `${reminderLabel(minutes)} before ${when}` : minutes === 0 ? `Right after ${when}` : `${reminderLabel(minutes)} after ${when}`
}

export const newEmailId = () => crypto.randomUUID().slice(0, 13)
