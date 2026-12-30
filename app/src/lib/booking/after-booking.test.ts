import { describe, expect, it } from 'vitest'
import { afterLinksSchema, afterUrlSchema, parseAfterLinks, siteOf, webAddress } from './after-booking'

describe('where guests go after booking (D-162)', () => {
  it('only takes secure pages on the web', () => {
    expect(webAddress('https://example.com/thanks?from=call')).toBe('https://example.com/thanks?from=call')
    expect(webAddress(' example.com/thanks ')).toBe('https://example.com/thanks')
    expect(webAddress('example.com:8443/thanks')).toBe('https://example.com:8443/thanks')
    for (const bad of ['', 'http://example.com', 'javascript:alert(1)', 'JavaScript:alert(1)//.com', 'data:text/html,hi', 'https://user:pass@example.com', 'https://localhost', 'https://10.0.0.1', '//', 'thanks', 'a b.com', 'https://.com', 'mailto:me@example.com']) expect([bad, webAddress(bad)]).toEqual([bad, null])
  })
  it('says what’s wrong', () => {
    expect(afterUrlSchema.parse('  ')).toBeNull()
    expect(afterUrlSchema.parse('example.com')).toBe('https://example.com/')
    expect(JSON.stringify(afterUrlSchema.safeParse('http://example.com').error?.issues)).toContain('secure page')
    expect(afterLinksSchema.safeParse(Array(4).fill({ label: 'Prepare', url: 'example.com' })).success).toBe(false)
    expect(afterLinksSchema.safeParse([{ label: ' ', url: 'example.com' }]).error?.issues[0].message).toBe('Give each link a name')
    expect(siteOf('https://www.example.com/a')).toBe('example.com')
  })
  it('leaves out saved links it can’t trust', () => {
    expect(parseAfterLinks([{ label: 'Ok', url: 'https://example.com/' }, { label: 'No', url: 'javascript:alert(1)' }, null, { label: 3, url: 'https://example.com/' }])).toEqual([{ label: 'Ok', url: 'https://example.com/' }])
    expect(parseAfterLinks(null)).toEqual([])
  })
})
