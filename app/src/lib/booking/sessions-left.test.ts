import { describe, expect, it } from 'vitest'
import { clientLinkEmail, guestCancelled, guestConfirmation, hostNewBooking } from './emails'
import { lastDayText, leftText } from './sessions-left'

describe('client links (D-137)', () => {
  it('say what’s left on them', () => {
    expect(leftText({ left: 8, total: 8 })).toBe('8 of 8 sessions left')
    expect(leftText({ left: 1, total: 8 })).toBe('1 of 8 sessions left')
    expect(leftText({ left: 0, total: 8 })).toBe('All 8 sessions are booked')
    expect(leftText({ left: 1, total: 1 })).toBe('1 session left')
    expect(leftText({ left: 0, total: 1 })).toBe('Your session is booked')
    expect(leftText({ left: null, total: null })).toBe('No limit on sessions')
  })

  it('say their last day, where the host is', () => {
    expect(lastDayText(new Date('2027-04-01T07:00:00Z'), 'America/Los_Angeles')).toBe('March 31, 2027')
    expect(lastDayText(new Date('2027-01-01T00:00:00Z'), 'UTC')).toBe('December 31, 2026')
  })

  const url = 'https://www.schedulefa.st/c/x'
  const d = { businessName: 'Willow', title: 'Coaching session', hostName: 'Maya', guestName: 'Ada', start: new Date('2026-11-09T18:00:00Z'), end: new Date('2026-11-09T19:00:00Z'), timeZone: 'America/Los_Angeles', manageUrl: 'https://www.schedulefa.st/m/x' }
  const link = { guestName: 'Ada', hostName: 'Maya', businessName: 'Willow', title: 'Coaching session', length: '60 minutes', price: null, lastDay: null, url }

  it('are emailed with how many sessions there are', () => {
    const m = clientLinkEmail({ ...link, sessions: { left: 8, total: 8 } })
    expect(m.subject).toBe('Book your 8 sessions with Willow')
    expect(m.text).toContain(`Book your sessions: ${url}`)
    expect(m.text).toContain('Sessions: 8')
    expect(clientLinkEmail({ ...link, sessions: { left: 5, total: 8 } }).text).toContain('Sessions: 5 of 8 left')
    const one = clientLinkEmail({ ...link, sessions: { left: 1, total: 1 } })
    expect(one.subject).toBe('Book your session with Willow')
    expect(one.text).not.toMatch(/sessions|Price|Last day/)
    const open = clientLinkEmail({ ...link, price: '$90', lastDay: 'March 31, 2027', sessions: { left: null, total: null } })
    expect(open.subject).toBe('Book your sessions with Willow')
    expect(open.text).toContain('Sessions: As many as you like')
    expect(open.text).toContain('Price: $90 each, paid when you book')
    expect(open.text).toContain('Last day: March 31, 2027')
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
    const open = { ...d, sessions: { left: null, total: null, url } }
    expect(guestConfirmation(open).text).toContain(`Book your next session: ${url}`)
    expect(guestConfirmation(open).text).not.toContain('No limit')
    expect(guestCancelled(open, 'guest', 'not_paid').text).toContain('You can book another time with your link.')
  })

  it('are named to the host, without the link itself', () => {
    const m = hostNewBooking({ ...d, manageUrl: undefined, guestEmail: 'ada@example.com', extras: [], url: 'https://www.schedulefa.st/app/bookings/1', sessions: { left: 5, total: 8 } })
    expect(m.text).toContain('Client link: 5 of 8 sessions left')
    expect(m.text).not.toContain('/c/')
  })
})
