import { describe, expect, it } from 'vitest'
import { READY_EMAILS, autoEmailsSchema, delaysFor, fillIn, parseAutoEmail, whenLabel, withSince, type AutoEmail } from './auto-emails'
import { automaticEmail } from './emails'
import { emailsSummary } from './summaries'

const thanks: AutoEmail = { id: 'a', on: 'after', minutes: 60, subject: 'Thanks', body: 'Hi', again: false, since: 5 }

describe('automatic emails (D-158)', () => {
  it('has ones to start from that can all be saved, chosen from the lists and filled in', () => {
    expect(autoEmailsSchema.safeParse(READY_EMAILS.map((r, i) => ({ ...r.email, id: `e${i}` }))).success).toBe(true)
    for (const { email } of READY_EMAILS) {
      expect(delaysFor(email.on)).toContain(email.minutes)
      expect(fillIn(`${email.subject} ${email.body}`, { guestName: 'Jo Hill', title: 'Chat', hostName: 'Ann', businessName: 'Willow' })).not.toMatch(/[{}]/)
    }
  })
  it('says when each goes', () => {
    expect(whenLabel(thanks)).toBe('1 hour after it’s over')
    expect(whenLabel({ on: 'before', minutes: 1440 })).toBe('1 day before it starts')
    expect(whenLabel({ on: 'booked', minutes: 0 })).toBe('Right after they book')
    expect([[], [thanks], [thanks, thanks]].map(emailsSummary)).toEqual(['None', '1 hour after it’s over', '2 emails'])
  })
  it('starts counting again when it goes at another moment, but not for new words', () => {
    const next = withSince([{ ...thanks, subject: 'New words' }, { ...thanks, id: 'b' }], [thanks], 99)
    expect(next.map((e) => e.since)).toEqual([5, 99])
    expect(withSince([{ ...thanks, minutes: 120 }], [thanks], 99)[0].since).toBe(99)
  })
  it('refuses empty ones, two the same, and one just before it starts', () => {
    const error = (all: unknown) => autoEmailsSchema.safeParse(all).error?.issues[0].message
    expect(error([{ ...thanks, subject: ' ' }])).toBe('Each email needs a subject')
    expect(error([{ ...thanks, body: '' }])).toBe('Each email needs a message')
    expect(error([thanks, thanks])).toContain('Remove one')
    expect(error([{ ...thanks, on: 'before', minutes: 0 }])).toContain('30 minutes')
    expect(parseAutoEmail({ ...thanks, again: 'yes' })).toBeNull()
  })
  it('leaves unknown words alone, and draws the host’s words as words', () => {
    const d = { businessName: 'Willow', title: 'Chat', hostName: 'Ann', guestName: 'Jo Hill', start: new Date(0), end: new Date(1), timeZone: 'UTC', manageUrl: 'https://x.test/m' }
    expect(fillIn('{Name} {what} {constructor}', d)).toBe('Jo {what} {constructor}')
    const m = automaticEmail(d, { ...thanks, body: 'Hi <b>{name}</b>,\n\nSee you\nAnn' }, { book: 'https://x.test/b', stop: { url: 'https://x.test/s', post: 'https://x.test/p' } })
    expect(m.html).toContain('Hi &lt;b&gt;Jo&lt;/b&gt;,')
    expect(m.html).toContain('See you<br>Ann')
    expect(m.text).not.toContain('https://x.test/m')
    expect(m.headers).toEqual({ 'List-Unsubscribe': '<https://x.test/p>', 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' })
    // About a booking they still have: how to change it, and nothing to stop.
    const before = automaticEmail(d, { ...thanks, on: 'before', again: true }, { book: 'https://x.test/b', stop: { url: 'https://x.test/s', post: 'https://x.test/p' } })
    expect(before.text).toContain('https://x.test/m')
    expect(before.text).toContain('Book again: https://x.test/b')
    expect(before.headers).toBeUndefined()
  })
})
