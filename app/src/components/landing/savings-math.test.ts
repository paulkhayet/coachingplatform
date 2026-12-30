import { describe, expect, it } from 'vitest'
import { PRO } from '@/lib/billing/plans'
import { afterYears, MONTHLY, PASSES_PRO_IN, teamFor } from './savings-math'

describe('what the home page says paying once saves (D-183)', () => {
  it('is true', () => {
    expect(PASSES_PRO_IN * MONTHLY.one).toBeGreaterThan(PRO.cents)
    expect((PASSES_PRO_IN - 1) * MONTHLY.one).toBeLessThanOrEqual(PRO.cents)
    for (const years of [1, 2, 3]) expect(afterYears(years).subscription).toBeGreaterThan(afterYears(years).pro)
    for (const people of [2, 5, 20]) expect(teamFor(people).aYear).toBeGreaterThan(teamFor(people).once)
  })

  it('adds up at today’s prices', () => {
    expect(PASSES_PRO_IN).toBe(5)
    expect(afterYears(3)).toEqual({ years: 3, subscription: 36000, pro: 4900 })
    expect(teamFor(5)).toEqual({ people: 5, once: 14500, aYear: 96000 })
  })
})
