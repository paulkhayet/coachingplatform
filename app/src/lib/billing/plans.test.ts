import { describe, expect, it } from 'vitest'
import { MAX_TEAM_SEATS, PRO, TEAM, chosenSeats, planLimits, planRows, seatsCents, upgradeMessage } from './plans'

describe('plans', () => {
  it('limits Free to one person, one event type and free calls', () => {
    expect(planLimits('free')).toEqual({ people: 1, bookingPages: 1, paidCalls: false, zoom: false, clients: false, reminders: false, teamDashboard: false, customQuestions: false, severalLengths: false, hideBranding: false, brandColor: false })
  })

  it('gives Pro and Team the same things, and Team its people too (D-086)', () => {
    const paid = { bookingPages: null, paidCalls: true, zoom: true, reminders: true, customQuestions: true, severalLengths: true, hideBranding: true, brandColor: true }
    expect(planLimits('pro')).toEqual({ ...paid, people: 1, clients: false, teamDashboard: false })
    expect(planLimits('team', 4)).toEqual({ ...paid, people: 4, clients: true, teamDashboard: true })
    expect(planLimits('team', 4, false)).toEqual({ ...paid, people: 4, clients: false, teamDashboard: false })
    expect(planLimits('team', 0).people).toBe(1)
  })

  it('charges $49 for the first person and $39 for everyone after', () => {
    expect(seatsCents(0, 1)).toBe(PRO.cents)
    expect(seatsCents(0, 2)).toBe(8800)
    expect(seatsCents(0, 5)).toBe(20500)
    expect(seatsCents(0, 10)).toBe(40000)
    // Growing costs the same as having bought them together.
    expect(seatsCents(0, 3) + seatsCents(3, 10)).toBe(seatsCents(0, 10))
    expect(seatsCents(1, 2)).toBe(TEAM.extra.cents)
    expect([seatsCents(5, 5), seatsCents(5, 2), seatsCents(0, 0)]).toEqual([0, 0, 0])
  })

  it('takes the team size as typed, but never fewer than the people on the team', () => {
    expect(chosenSeats('5', 2)).toBe(5)
    expect(chosenSeats(' 3 ', 1)).toBe(3)
    expect(chosenSeats('2', 4)).toBe(4)
    expect(chosenSeats(9999, 1)).toBe(MAX_TEAM_SEATS)
    for (const bad of ['0', '-2', '2.5', '', 'five', null, undefined]) expect(chosenSeats(bad, 1)).toBeNull()
  })

  it('shows what each kind of account gets, and Zoom only where it’s offered', () => {
    const features = (o: { personal: boolean; zoom: boolean }) => planRows(o).map((r) => r.feature).join()
    expect(features({ personal: true, zoom: false })).not.toMatch(/Zoom|People/)
    expect(features({ personal: false, zoom: true })).toMatch(/People.*Zoom/)
  })

  it('points each kind of account at the plan it can buy', () => {
    expect(upgradeMessage('customQuestions', true)).toBe('Your own questions are part of Pro. Remove them to save, or get Pro in Settings → Plan.')
    expect(upgradeMessage('people', false)).toBe('Adding people is part of Team. Get Team in Settings → Plan.')
    for (const feature of ['bookingPages', 'customQuestions', 'severalLengths', 'reminders', 'paidCalls', 'zoom', 'brandColor', 'people'] as const) {
      expect(upgradeMessage(feature, true)).not.toMatch(/Team/)
      expect(upgradeMessage(feature, false)).not.toMatch(/Pro\b/)
    }
  })
})
