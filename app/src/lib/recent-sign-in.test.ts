import { describe, expect, it } from 'vitest'
import { signedInRecently } from './recent-sign-in'

describe('signedInRecently', () => {
  const now = Date.UTC(2026, 11, 24, 12)
  const minutesAgo = (n: number) => ({ method: 'password', timestamp: now / 1000 - n * 60 })

  it('needs a sign-in within the last hour', () => {
    expect(signedInRecently([minutesAgo(59)], now)).toBe(true)
    expect(signedInRecently([minutesAgo(60)], now)).toBe(false)
    expect(signedInRecently([minutesAgo(5000), minutesAgo(2)], now)).toBe(true)
  })

  it('says no when the session doesn’t say when', () => {
    expect(signedInRecently(undefined, now)).toBe(false)
    expect(signedInRecently([], now)).toBe(false)
    expect(signedInRecently(['password'], now)).toBe(false)
  })
})
