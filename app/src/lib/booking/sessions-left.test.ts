import { describe, expect, it } from 'vitest'
import { clientLinkEmail, guestCancelled, guestConfirmation, hostNewBooking } from './emails'
import { leftText } from './sessions-left'

describe('client links (D-137)', () => {
  it('say what’s left on them', () => {
    expect(leftText({ left: 8, total: 8 })).toBe('8 of 8 sessions left')
    expect(leftText({ left: 1, total: 8 })).toBe('1 of 8 sessions left')
    expect(leftText({ left: 0, total: 8 })).toBe('All 8 sessions are booked')
    expect(leftText({ left: 1, total: 1 })).toBe('1 session left')
    expect(leftText({ left: 0, total: 1 })).toBe('Your session is booked')
  })

  const url = 'https://www.schedulefa.st/c/x'
  const d = { businessName: 'Willow', title: 'Coaching session', hostName: 'Maya', guestName: 'Ada', start: new Date('2026-11-09T18:00:00Z'), end: new Date('2026-11-09T19:00:00Z'), timeZone: 'America/Los_Angeles', manageUrl: 'https://www.schedulefa.st/m/x' }
  const link = { guestName: 'Ada', hostName: 'Maya', businessName: 'Willow', title: 'Coaching session', minutes: 60, url }

  it('are emailed with how many sessions there are', () => {
    const m = clientLinkEmail({ ...link, sessions: { left: 8, total: 8 } })
    expect(m.subject).toBe('Book your 8 sessions with Willow')
    expect(m.text).toContain(`Book your sessions: ${url}`)
    expect(m.text).toContain('Sessions: 8')
    expect(clientLinkEmail({ ...link, sessions: { left: 5, total: 8 } }).text).toContain('Sessions: 5 of 8 left')
    const one = clientLinkEmail({ ...link, sessions: { left: 1, total: 1 } })
    expect(one.subject).toBe('Book your session with Willow')
    expect(one.text).not.toMatch(/sessions/)
  })

  it('are in the emails about each session, until there are none left', () => {
    const some = guestConfirmation({ ...d, sessions: { left: 5, total: 8, url } })
    expect(some.text).toContain('You have 5 of 8 sessions left.')
    expect(some.text).toContain(`Book your next session: ${url}`)
    expect(some.html).toContain(`href="${url}"`)
    const none = guestConfirmation({ ...d, sessions: { left: 0, total: 8, url } })
    expect(none.text).toContain('All 8 sessions are booked.')
    expect(none.text).not.toContain(url)
    // One session needs no counting.
    expect(guestConfirmation({ ...d, sessions: { left: 0, total: 1, url } }).text).not.toContain('session is booked')
    expect(guestCancelled({ ...d, sessions: { left: 6, total: 8, url } }, 'guest', 'not_paid').text).toContain('It’s back on your link: you have 6 of 8 sessions left.')
    expect(guestConfirmation(d).text).not.toMatch(/session.* left/)
  })

  it('are named to the host, without the link itself', () => {
    const m = hostNewBooking({ ...d, manageUrl: undefined, guestEmail: 'ada@example.com', extras: [], sessions: { left: 5, total: 8 } })
    expect(m.text).toContain('Client link: 5 of 8 sessions left')
    expect(m.text).not.toContain('/c/')
  })
})
