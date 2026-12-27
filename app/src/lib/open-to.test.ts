import { describe, expect, it } from 'vitest'
import { openTo } from './open-to'

describe('connections still under review', () => {
  it('are for the listed addresses only, until they open to everyone', () => {
    expect(openTo('Coach@Example.com', { testers: 'coach@example.com, other@example.com' })).toBe(true)
    expect(openTo('someone@example.com', { testers: 'coach@example.com' })).toBe(false)
    expect(openTo('someone@example.com', { open: 'true' })).toBe(true)
    expect(openTo('someone@example.com', { open: 'false' })).toBe(false)
    expect(openTo('someone@example.com', {})).toBe(false)
    expect(openTo('', { testers: ' , ' })).toBe(false)
  })
})
