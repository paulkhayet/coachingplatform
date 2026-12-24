import { describe, expect, it } from 'vitest'
import { networkOf, visitorAddress } from './rate-limit'

describe('telling visitors apart (D-079)', () => {
  it('uses the address Vercel reports, before anything a visitor could send', () => {
    expect(visitorAddress(new Headers({ 'x-vercel-forwarded-for': '203.0.113.7', 'x-forwarded-for': '10.0.0.1' }))).toBe('203.0.113.7')
    expect(visitorAddress(new Headers({ 'x-forwarded-for': '203.0.113.7, 10.0.0.1' }))).toBe('203.0.113.7')
    expect(visitorAddress(new Headers())).toBeNull()
  })

  it('counts one IPv6 network as one visitor', () => {
    expect(networkOf('2001:db8:1:2:aaaa::1')).toBe('2001:db8:1:2')
    expect(networkOf('2001:0db8:0001:0002:bbbb:0:0:9')).toBe('2001:db8:1:2')
    expect(networkOf('2001:db8::1')).toBe('2001:db8:0:0')
    expect(networkOf('::1')).toBe('0:0:0:0')
    expect(networkOf('2001:db8:1:3::1')).not.toBe(networkOf('2001:db8:1:2::1'))
    expect(networkOf('::ffff:203.0.113.7')).toBe('203.0.113.7')
  })
})
