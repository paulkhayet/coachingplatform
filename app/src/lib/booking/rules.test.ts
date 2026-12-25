import { describe, expect, it } from 'vitest'
import type { BookingQuestion } from '@/db/schema'
import { addsQuestions, parseQuestions, questionsSchema, readAnswers } from './questions'
import { answerBy, deriveKey, fairestFirst, formatCents, guestCanChange, manageToken, parseDollars, payBy, refundOnCancel, verifyManageToken } from './policy'
import { familySessionEmail, guestCancelled, guestConfirmation, guestRequestClosed, guestRequested, whenText } from './emails'

const q = (over: Partial<BookingQuestion>): BookingQuestion => ({ id: 'abc123', label: 'Goals?', type: 'short', options: [], required: false, ...over })

describe('booking questions', () => {
  it('requires choices for choice questions and rejects duplicates', () => {
    expect(questionsSchema.safeParse([q({ type: 'single', options: ['Yes'] })]).success).toBe(false)
    expect(questionsSchema.safeParse([q({ type: 'multiple', options: ['A', 'A'] })]).success).toBe(false)
    expect(questionsSchema.safeParse([q({ type: 'single', options: ['Yes', 'No'] })]).success).toBe(true)
  })

  it('drops malformed stored questions instead of failing', () => {
    expect(parseQuestions([{ nope: true }])).toEqual([])
    expect(parseQuestions([q({ type: 'short', options: ['stray'] })])[0].options).toEqual([])
  })
  it('tells new and changed questions from kept, reordered and removed ones (D-083)', () => {
    const [a, b] = [q({ id: 'first00' }), q({ id: 'second0' })]
    expect(addsQuestions([a, b], [b, a])).toBe(false)
    expect(addsQuestions([a, b], [b])).toBe(false)
    expect(addsQuestions([], [])).toBe(false)
    expect(addsQuestions([a], [a, b])).toBe(true)
    expect(addsQuestions([a], [{ ...a, label: 'Something else?' }])).toBe(true)
    expect(addsQuestions([a], [{ ...a, required: !a.required }])).toBe(true)
  })

  it('checks guest answers against the questions', () => {
    const questions = [
      q({ id: 'goal000', label: 'Goal', required: true }),
      q({ id: 'grade00', label: 'Subject', type: 'single', options: ['Math', 'English'], required: true }),
      q({ id: 'days000', label: 'Days', type: 'multiple', options: ['Mon', 'Tue', 'Wed'] }),
    ]
    const form: Record<string, string[]> = { q_goal000: ['  SAT prep '], q_grade00: ['Math'], q_days000: ['Mon', 'Wed'] }
    const ok = readAnswers(questions, (n) => form[n] ?? [])
    expect(ok.errors).toEqual({})
    expect(ok.answers).toEqual([
      { questionId: 'goal000', label: 'Goal', value: 'SAT prep' },
      { questionId: 'grade00', label: 'Subject', value: 'Math' },
      { questionId: 'days000', label: 'Days', value: ['Mon', 'Wed'] },
    ])
    const bad = readAnswers(questions, (n) => ({ q_grade00: ['Science'] } as Record<string, string[]>)[n] ?? [])
    expect(bad.errors).toEqual({ q_goal000: 'Please answer this question', q_grade00: 'Choose from the options given' })
  })
})

describe('refunds', () => {
  const startsAt = new Date('2026-12-10T17:00:00Z')
  it('refunds guests who cancel before the cutoff, not after', () => {
    expect(refundOnCancel({ paid: true, cancelledBy: 'guest', startsAt, cutoffHours: 24, now: new Date('2026-12-09T16:00:00Z') })).toBe('full')
    expect(refundOnCancel({ paid: true, cancelledBy: 'guest', startsAt, cutoffHours: 24, now: new Date('2026-12-09T18:00:00Z') })).toBe('none')
  })
  it('always refunds when the business cancels, and ignores unpaid calls', () => {
    expect(refundOnCancel({ paid: true, cancelledBy: 'business', startsAt, cutoffHours: 24, now: new Date('2026-12-10T16:59:00Z') })).toBe('full')
    expect(refundOnCancel({ paid: false, cancelledBy: 'guest', startsAt, cutoffHours: 24 })).toBe('not_paid')
  })
  it('lets guests change a call only before it starts', () => {
    expect(guestCanChange(startsAt, new Date('2026-12-10T16:59:00Z'))).toBe(true)
    expect(guestCanChange(startsAt, new Date('2026-12-10T17:00:00Z'))).toBe(false)
  })
})

describe('manage links', () => {
  const key = deriveKey(Buffer.alloc(32, 7).toString('base64'), 'booking manage links')
  const id = '3f0c5a7e-1d2b-4c3d-9e8f-0a1b2c3d4e5f'
  it('verifies genuine links and rejects tampered or foreign ones', () => {
    const token = manageToken(id, key)
    expect(verifyManageToken(token, key)).toBe(id)
    expect(verifyManageToken(token.replace(id, '3f0c5a7e-1d2b-4c3d-9e8f-0a1b2c3d4e50'), key)).toBeNull()
    expect(verifyManageToken(token, deriveKey(Buffer.alloc(32, 8).toString('base64'), 'booking manage links'))).toBeNull()
    expect(verifyManageToken('not-a-token', key)).toBeNull()
  })
  it('derives different keys for different purposes', () => {
    const master = Buffer.alloc(32, 7).toString('base64')
    expect(deriveKey(master, 'a').equals(deriveKey(master, 'b'))).toBe(false)
  })
})

describe('money', () => {
  it('parses and formats dollars', () => {
    expect(parseDollars('45')).toBe(4500)
    expect(parseDollars('$1,250.5')).toBe(125050)
    expect(parseDollars('')).toBeNull()
    expect(parseDollars('4.999')).toBeNaN()
    expect(formatCents(4500)).toBe('$45')
    expect(formatCents(4550)).toBe('$45.50')
  })
})

describe('requests (D-105)', () => {
  const now = new Date('2026-11-09T18:00:00Z')
  const at = (hours: number) => new Date(now.getTime() + hours * 3600_000)
  it('always run out before the meeting', () => {
    expect(answerBy(at(24 * 30), now)).toEqual(at(72))
    expect(answerBy(at(73), now)).toEqual(at(72))
    expect(answerBy(at(48), now)).toEqual(at(47))
    expect(answerBy(at(2), now)).toEqual(at(1))
    expect(answerBy(at(1), now)).toEqual(at(0.5))
    for (const hours of [0.1, 1, 5, 71, 72.5, 200]) {
      expect(answerBy(at(hours), now).getTime()).toBeGreaterThan(now.getTime())
      expect(answerBy(at(hours), now).getTime()).toBeLessThan(at(hours).getTime())
    }
  })
  it('give a guest up to a day to pay, which is as long as Stripe allows', () => {
    expect(payBy(at(24 * 30), now)).toEqual(at(24))
    expect(payBy(at(10), now)).toEqual(at(9))
  })
})

describe('emails', () => {
  const d = { businessName: 'Willow <Coaching>', title: 'Intro call', hostName: 'Eleni', guestName: 'Jo', start: new Date('2026-11-09T18:00:00Z'), end: new Date('2026-11-09T18:30:00Z'), timeZone: 'America/Los_Angeles', manageUrl: 'https://www.schedulefa.st/m/x' }
  it('shows the time in the guest’s zone and escapes HTML', () => {
    expect(whenText(d.start, d.end, d.timeZone)).toBe('Monday, November 9, 2026, 10:00 AM – 10:30 AM PST')
    const m = guestConfirmation(d)
    expect(m.subject).toBe('Booked: Intro call with Willow <Coaching>')
    expect(m.html).toContain('Willow &lt;Coaching&gt;')
    expect(m.text).toContain('Reschedule or cancel: https://www.schedulefa.st/m/x')
  })
  it('explains the refund on cancellation', () => {
    expect(guestCancelled(d, 'guest', 'none').text).toContain('after the refund cutoff')
    expect(guestCancelled(d, 'business', 'full').text).toContain('full refund')
  })
  it('passes on the host’s message, safely (D-082)', () => {
    expect(guestCancelled(d, 'business', 'not_paid').text).not.toContain('Message from')
    const email = guestCancelled(d, 'business', 'not_paid', 'I’m ill, sorry. <b>Next week?</b>')
    expect(email.text).toContain(`Message from ${d.hostName}: “I’m ill, sorry. <b>Next week?</b>”`)
    expect(email.html).toContain('&lt;b&gt;Next week?&lt;/b&gt;')
  })
  it('heads the email with the business logo, or its name without one', () => {
    const withLogo = guestConfirmation({ ...d, logoUrl: 'https://x.supabase.co/storage/v1/object/public/business-logos/b/logo.webp' })
    expect(withLogo.html).toContain('<img src="https://x.supabase.co/storage/v1/object/public/business-logos/b/logo.webp" alt="Willow &lt;Coaching&gt;"')
    expect(guestConfirmation(d).html).not.toContain('<img')
    expect(guestConfirmation(d).html).toContain('font-weight:600;color:#17181c">Willow &lt;Coaching&gt;</p>')
  })
  it('never says a request is booked, or where to go (D-105)', () => {
    const ask = { answerBy: new Date('2026-11-08T18:00:00Z') }
    const m = guestRequested({ ...d, location: 'https://zoom.us/j/1' }, ask)
    expect(m.text).toContain('until Sunday, November 8 at 10:00 AM PST')
    expect(m.text).toContain('Take back this request: https://www.schedulefa.st/m/x')
    expect(m.text).not.toMatch(/zoom\.us|booked|charged/i)
    expect(guestRequested(d, { ...ask, price: '$45' }).text).toContain('You haven’t been charged. If they accept, we’ll send you a link to pay $45.')
    expect(guestRequestClosed(d, 'unanswered', { priced: false, bookUrl: 'https://www.schedulefa.st/ada' }).text).not.toContain('charged')
  })
  it('leaves our name off when the plan includes that (D-083)', () => {
    expect(guestConfirmation(d).html).toContain('Sent by schedulefa.st')
    expect(guestConfirmation({ ...d, hideBranding: true }).html).not.toContain('Sent by schedulefa.st')
  })
  it('uses the host’s own color, with text on it that can be read (D-108)', () => {
    expect(guestConfirmation(d).html).toContain('background:#3f61ea;color:#ffffff;')
    const html = guestConfirmation({ ...d, color: '#facc15', location: 'https://zoom.us/j/1' }).html
    expect(html).toContain('background:#facc15;color:#000000;')
    expect(html).toMatch(/href="https:\/\/zoom\.us\/j\/1" class="lk" style="color:#[0-9a-f]{6};/)
    expect(html).not.toMatch(/#3f61ea|style="color:#facc15/)
  })
  it('opens with the day and time, and the inbox shows them too (D-118)', () => {
    const { html, text } = guestConfirmation(d)
    expect(html).toContain('>NOV</td>')
    expect(html).toContain('>Monday, November 9, 2026</p>')
    expect(html).toContain('>10:00 AM – 10:30 AM PST</p>')
    expect(html).toMatch(/opacity:0;[^>]*>Monday, November 9, 2026, 10:00 AM/)
    // Once, not again in the list under it.
    expect(html).not.toContain('>When</td>')
    expect(text).toContain('When: Monday, November 9, 2026, 10:00 AM – 10:30 AM PST')
  })
  it('writes family copies about the student, with the portal link and no manage link (D-073)', () => {
    const m = familySessionEmail({ ...d, guestName: 'Maya', portalUrl: 'https://www.schedulefa.st/family' }, 'reminder')
    expect(m.subject).toBe('Reminder: Maya’s Intro call')
    expect(m.text).toContain('Open the family portal: https://www.schedulefa.st/family')
    expect(m.text).not.toContain('/m/x')
    expect(familySessionEmail({ ...d, guestName: 'Maya', portalUrl: 'https://www.schedulefa.st/family', location: 'https://zoom.us/j/1' }, 'cancelled').text).not.toContain('zoom.us')
  })
})

describe('shared pages (D-061)', () => {
  it('offers the call to the coach with the fewest calls first, ties at random', () => {
    const load = new Map([['a', 3], ['b', 1]])
    expect(fairestFirst(['a', 'b', 'c'], load, () => 0.5)).toEqual(['c', 'b', 'a'])
    const seq = [0.9, 0.1]
    expect(fairestFirst(['x', 'y'], new Map(), () => seq.shift()!)).toEqual(['y', 'x'])
  })
})
