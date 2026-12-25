import { describe, expect, it } from 'vitest'
import { timeRange } from './when'

const at = (iso: string) => new Date(iso)

describe('timeRange', () => {
  it('says AM or PM once when both ends share it', () => {
    expect(timeRange(at('2026-12-28T10:00:00Z'), at('2026-12-28T10:45:00Z'), 'UTC')).toBe('10:00 – 10:45 AM')
  })
  it('says both across noon and midnight', () => {
    expect(timeRange(at('2026-12-28T11:30:00Z'), at('2026-12-28T12:15:00Z'), 'UTC')).toBe('11:30 AM – 12:15 PM')
    expect(timeRange(at('2026-12-28T23:30:00Z'), at('2026-12-29T00:15:00Z'), 'UTC')).toBe('11:30 PM – 12:15 AM')
  })
  it('adds the time zone when asked', () => {
    expect(timeRange(at('2026-07-01T17:00:00Z'), at('2026-07-01T17:30:00Z'), 'America/New_York', { zone: true })).toBe('1:00 – 1:30 PM EDT')
  })
})
