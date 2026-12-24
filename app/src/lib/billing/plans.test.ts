import { describe, expect, it } from 'vitest'
import { FREE_VS_PRO, MAX_TEAM_SEATS, PRO, bestYearlySaving, formatDollars, formatPlanPrice, monthlyDollars, planFromLookupKey, planLimits, planTotalCents, priceLookupKey, teamSeats, upgradeMessage, yearlyDollars } from './plans'

describe('plans', () => {
  it('limits the free plan to one person, one page and free calls', () => {
    expect(planLimits('free')).toEqual({ people: 1, bookingPages: 1, paidCalls: false, zoom: false, clients: false, reminders: false, teamDashboard: false, customQuestions: false, hideBranding: false })
    expect([planLimits('solo').teamDashboard, planLimits('team').teamDashboard]).toEqual([false, true])
    expect(planLimits('solo')).toMatchObject({ people: 1, bookingPages: null, paidCalls: true, clients: true, reminders: true })
    expect(planLimits('team', 4).people).toBe(4)
    expect(planLimits('team', 0).people).toBe(1)
  })

  it('gives Pro what it’s sold with, and nothing a personal account can’t use (D-083)', () => {
    expect(planLimits('pro')).toEqual({ people: 1, bookingPages: null, paidCalls: false, zoom: false, clients: false, reminders: true, teamDashboard: false, customQuestions: true, hideBranding: true })
    for (const plan of ['solo', 'team'] as const) expect(planLimits(plan)).toMatchObject({ customQuestions: true, hideBranding: true })
    expect(FREE_VS_PRO).toHaveLength(4)
    expect(PRO.cents).toBe(4900)
    // Webhooks tell our own subscriptions apart by lookup key; Pro isn't one.
    expect(planFromLookupKey(PRO.lookupKey)).toBeNull()
  })

  it('points each kind of account at the plan it can buy', () => {
    expect(upgradeMessage('customQuestions', true)).toContain('Pro')
    expect(upgradeMessage('customQuestions', false)).toContain('Solo or Team')
    for (const feature of ['bookingPages', 'customQuestions', 'paidCalls', 'zoom', 'people'] as const) expect(upgradeMessage(feature, true)).not.toMatch(/Solo|Team|Subscription/)
  })

  it('bills Team for the size the owner chooses, never fewer than the people on the team', () => {
    expect(teamSeats('5', 2)).toBe(5)
    expect(teamSeats(' 3 ', 1)).toBe(3)
    expect(teamSeats('2', 4)).toBe(4)
    expect(teamSeats(9999, 1)).toBe(MAX_TEAM_SEATS)
    expect(teamSeats('0', 1)).toBeNull()
    expect(teamSeats('2.5', 1)).toBeNull()
    expect(teamSeats('', 1)).toBeNull()
    expect(teamSeats(null, 1)).toBeNull()
    expect(planTotalCents('team', 'year', 5)).toBe(5 * 18000)
    expect(planTotalCents('team', 'month', 0)).toBe(1700)
    expect(planTotalCents('solo', 'year', 5)).toBe(12000)
  })

  it('round-trips Stripe lookup keys and ignores others', () => {
    expect(planFromLookupKey(priceLookupKey('team', 'month'))).toEqual({ plan: 'team', interval: 'month' })
    expect(planFromLookupKey('something_else')).toBeNull()
    expect(planFromLookupKey(null)).toBeNull()
  })

  it('works out monthly prices and the yearly saving from the plan prices', () => {
    expect(monthlyDollars('solo', 'year')).toBe(10)
    expect(monthlyDollars('team', 'month')).toBe(17)
    expect(yearlyDollars('team')).toBe(180)
    expect(bestYearlySaving()).toBe(17)
    expect(formatDollars(12.5)).toBe('12.50')
  })

  it('shows the advertised prices (D-069)', () => {
    expect(formatPlanPrice('solo', 'year')).toBe('$10/month, billed yearly')
    expect(formatPlanPrice('solo', 'month')).toBe('$12/month')
    expect(formatPlanPrice('team', 'year')).toBe('$15/month per person, billed yearly')
    expect(formatPlanPrice('team', 'month')).toBe('$17/month per person')
  })
})
