import { describe, expect, it } from 'vitest'
import { cleanSource, sourceFrom, sourceName } from './visit-source'

describe('where visitors come from (D-146)', () => {
  const from = (search: string, referrer = '') => sourceFrom(search, referrer, 'www.schedulefa.st')

  it('uses the campaign in the link before the website it was on', () => {
    expect(from('?utm_source=Spring%20Newsletter&utm_medium=email', 'https://mail.google.com/')).toBe('spring newsletter')
    expect(from('?name=Ada', 'https://www.example-coach.com/contact?id=7')).toBe('example-coach.com')
    expect(from('', 'https://www.google.co.uk/search?q=private+words')).toBe('Google')
  })

  it('knows our own “Powered by” links', () => {
    expect([from('?ref=booking-page', 'https://www.schedulefa.st/ada'), from('?ref=embed', 'https://www.example-coach.com/'), from('?ref=other')]).toEqual(['a booking page', 'a booking page', null])
    expect(sourceName(cleanSource('a booking page'))).toBe('A booking page')
  })

  it('gives one name to places people come from in several ways', () => {
    expect(['https://l.instagram.com/', 'https://www.instagram.com/p/1'].map((r) => from('', r))).toEqual(['Instagram', 'Instagram'])
    expect(['ig', 'Instagram', 'https://t.co/x', 'lnkd.in', 'mail.google.com', 'notgoogle.com', 'x.com', 'netflix.com'].map(cleanSource)).toEqual(['Instagram', 'Instagram', null, 'LinkedIn', 'Gmail', 'notgoogle.com', 'X', 'netflix.com'])
  })

  it('shows campaigns with a capital, and websites as they are', () => {
    expect(['spring newsletter', 'Google', 'example-coach.com', null].map(sourceName)).toEqual(['Spring newsletter', 'Google', 'example-coach.com', 'Direct or unknown'])
  })

  it('says nothing for our own pages, no referrer, or anything that isn’t a name', () => {
    expect([from('', 'https://www.schedulefa.st/ada'), from(''), from('', 'nonsense'), from('?utm_source=')]).toEqual([null, null, null, null])
    expect(['ada@example.com', '<b>hi</b>', 'https://a.com/x', 'a'.repeat(61), '-x', '', 7, null, { a: 1 }].map(cleanSource)).toEqual(Array(9).fill(null))
    expect(cleanSource('café münchen')).toBe('café münchen')
  })
})
