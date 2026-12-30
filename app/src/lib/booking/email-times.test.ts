import { describe, expect, it } from 'vitest'
import { emailTimes, timeFrom, timeInLink, timeLink } from './email-times'

describe('times in an email (D-168)', () => {
  it('puts a time in a link and reads it back', () => {
    expect(timeInLink('2027-01-12T09:30:00.000Z')).toBe('2027-01-12T09:30Z')
    expect(timeFrom('2027-01-12T09:30Z')).toBe('2027-01-12T09:30:00.000Z')
    expect(timeFrom('2027-01-12T09:30:00.000Z')).toBe('2027-01-12T09:30:00.000Z')
    for (const bad of ['', 'tomorrow', '2027-01-12', '2027-13-45T09:30Z', '2027-01-12T09:30+02:00']) expect(timeFrom(bad), bad).toBeNull()
  })

  it('carries the length and person when there’s a choice', () => {
    expect(timeLink('https://x.test/a/b', '2027-01-12T09:30:00.000Z')).toBe('https://x.test/a/b?at=2027-01-12T09:30Z')
    expect(timeLink('https://x.test/a/b', '2027-01-12T09:30:00.000Z', { minutes: 45, person: 'ana-lopez' })).toBe('https://x.test/a/b?at=2027-01-12T09:30Z&length=45&with=ana-lopez')
  })

  it('writes the days in order, in the zone asked for, with each time a link', () => {
    const { html, text } = emailTimes({ title: 'Q&A <call>', about: '30 minutes', url: 'https://x.test/a/b', starts: ['2027-01-13T02:00:00.000Z', '2027-01-12T23:30:00.000Z', '2027-01-14T18:00:00.000Z'], timeZone: 'America/New_York' })
    // Late on the 12th in London is still the evening of the 12th in New York, for both.
    expect(text.split('\n\n')).toEqual([
      'Q&A <call>\n30 minutes',
      'Tuesday, January 12\n6:30 PM: https://x.test/a/b?at=2027-01-12T23:30Z\n9:00 PM: https://x.test/a/b?at=2027-01-13T02:00Z',
      'Thursday, January 14\n1:00 PM: https://x.test/a/b?at=2027-01-14T18:00Z',
      expect.stringMatching(/^Times are in Eastern Time\. All the open times: https:\/\/x\.test\/a\/b$/),
    ])
    expect(html).toContain('<strong>Q&amp;A &lt;call&gt;</strong>')
    expect(html).toContain('<a href="https://x.test/a/b?at=2027-01-12T23:30Z" target="_blank">6:30 PM</a>')
    expect(html.match(/<a /g)).toHaveLength(4)
  })
})
