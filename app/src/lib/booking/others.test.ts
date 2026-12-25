import { describe, expect, it } from 'vitest'
import { guestConfirmation, invitedEmail, type CallDetails } from './emails'
import { hasWebAddress, readOthers } from './others'

describe('people a guest brings (D-101)', () => {
  it('reads addresses however they’re typed, once each', () => {
    expect(readOthers('')).toEqual({ emails: [] })
    expect(readOthers(' Ann@Example.com, bo@example.com;\ncy@example.com  ann@example.com ')).toEqual({ emails: ['ann@example.com', 'bo@example.com', 'cy@example.com'] })
    // The guest and the host get their own emails.
    expect(readOthers('me@example.com, ann@example.com, host@example.com', ['me@example.com', 'Host@example.com', null])).toEqual({ emails: ['ann@example.com'] })
  })

  it('refuses unfinished addresses and long lists', () => {
    expect(readOthers('ann@example.com, bo@').error).toBe('“bo@” isn’t a complete email address')
    expect(readOthers(Array.from({ length: 6 }, (_, i) => `p${i}@example.com`).join()).error).toBe('You can add up to 5 people')
    expect(readOthers(Array.from({ length: 5 }, (_, i) => `p${i}@example.com`).join()).emails).toHaveLength(5)
  })

  it('spots a web address in a name, but not initials', () => {
    for (const bad of ['Win at evil.com', 'www.evil.co', 'EVIL.COM', 'https://evil.example/x']) expect(hasWebAddress(bad)).toBe(true)
    for (const fine of ['J.R.R. Tolkien', 'Dr. Ann St.John', 'Sam Lee, M.D.', 'Zoë O’Neil', 'Jo. Smith']) expect(hasWebAddress(fine)).toBe(false)
  })

  it('tells them what they need, and nothing that’s only the guest’s', () => {
    const d: CallDetails = {
      businessName: 'Reyes Group', title: 'Planning', hostName: 'Ada Reyes', guestName: 'Gus Lee', start: new Date('2031-06-04T10:00:00Z'), end: new Date('2031-06-04T10:30:00Z'), timeZone: 'UTC',
      location: 'https://meet.example/x', manageUrl: 'https://schedulefa.st/m/secret', paymentLine: '$45 paid', others: ['ann@example.com', 'bo@example.com'], calendarFile: true,
    }
    for (const kind of ['booked', 'moved', 'cancelled', 'link', 'host'] as const) {
      const mail = invitedEmail(d, kind)
      expect(mail.text + mail.html).not.toMatch(/secret|\$45|ann@|bo@/)
      expect(mail.text).toContain('because Gus Lee added you')
      expect(mail.text.includes('https://meet.example/x')).toBe(kind !== 'cancelled')
    }
    expect(invitedEmail(d, 'booked').subject).toBe('Invitation: Planning with Reyes Group')
    expect(guestConfirmation(d).text).toContain('Also invited: ann@example.com, bo@example.com')
  })
})
