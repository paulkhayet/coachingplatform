import { describe, expect, it } from 'vitest'
import { letterHtml } from './layout'

const start = new Date('2031-06-04T10:00:00Z')
const letter = { heading: 'You’re booked, Gus', paragraphs: ['Your Chat with Ana is confirmed.'] }
const hidden = /<div style="display:none[^>]*>(.*?)<\/div>/g

describe('hidden text in emails (D-148)', () => {
  it('has only the time, for the inbox to show', () => {
    const html = letterHtml({ ...letter, details: [['When', 'Wednesday', { start, end: new Date(+start + 1_800_000), timeZone: 'UTC' }]] })
    expect([...html.matchAll(hidden)].map((m) => m[1])).toEqual(['Wednesday'])
  })

  it('has none without a time, and never invisible characters', () => {
    const html = letterHtml(letter)
    expect(html).not.toMatch(/display:none|font-size:1px|opacity:0/)
    expect(html).not.toMatch(/&#847;|&zwnj;|\u200c|\u034f/)
  })
})
