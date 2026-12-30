import { describe, expect, it } from 'vitest'
import { CLIENT_LINKS, FREE_FEE_PERCENT, MAX_TEAM_SEATS, PRO, TEAM, chosenSeats, feeCents, planLimits, planRows, seatsCents, upgradeMessage } from './plans'

describe('plans', () => {
  it('limits Free to one person and one event type, and keeps 1% of payments (D-124)', () => {
    expect(planLimits('free')).toEqual({ people: 1, bookingPages: 1, feePercent: 1, zoom: false, reminders: false, bookingLimits: false, guestExtras: false, anyHours: false, severalLengths: false, clientLinks: false, oneOffs: false, polls: false, emailTimes: false, contacts: false, selling: false, webhooks: false, analytics: false, measuring: false, hideBranding: false, brandColor: false })
  })

  it('gives Pro and Team the same things, and Team its people too (D-086)', () => {
    const paid = { bookingPages: null, feePercent: 0, zoom: true, reminders: true, bookingLimits: true, guestExtras: true, anyHours: true, severalLengths: true, clientLinks: CLIENT_LINKS, oneOffs: true, polls: true, emailTimes: true, contacts: true, selling: true, webhooks: true, analytics: true, measuring: true, hideBranding: true, brandColor: true }
    expect(planLimits('pro')).toEqual({ ...paid, people: 1 })
    expect(planLimits('team', 4)).toEqual({ ...paid, people: 4 })
    expect(planLimits('team', 0).people).toBe(1)
  })

  it('never keeps more of a payment than the percentage it shows', () => {
    expect([4500, 4550, 199, 100, 99, 50].map((cents) => feeCents(cents, FREE_FEE_PERCENT))).toEqual([45, 45, 1, 1, 0, 0])
    expect(feeCents(1_000_000, FREE_FEE_PERCENT)).toBe(10_000)
    expect(feeCents(4500, planLimits('pro').feePercent)).toBe(0)
  })

  it('charges $49 for the first person and $24 for everyone after (D-125)', () => {
    expect(seatsCents(0, 1)).toBe(PRO.cents)
    expect(seatsCents(0, 2)).toBe(7300)
    expect(seatsCents(0, 5)).toBe(14500)
    expect(seatsCents(0, 10)).toBe(26500)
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
    expect(features({ personal: false, zoom: true })).toMatch(/Groups.*Templates.*Routing forms/)
    expect(features({ personal: true, zoom: true })).not.toMatch(/Groups|Templates|Routing/)
    // Hidden for now (D-139).
    expect(features({ personal: true, zoom: true }).includes('Client links')).toBe(CLIENT_LINKS)
  })

  it('points each kind of account at the plan it can buy', () => {
    expect(upgradeMessage('severalLengths', true)).toBe('Offering several lengths is part of Pro. Offer just one to save, or get Pro in Settings → Plan.')
    expect(upgradeMessage('people', false)).toBe('Adding people is part of Team. Get Team in Settings → Plan.')
    // Pro is for one person, so adding people is the one thing it can't do (D-133).
    expect(upgradeMessage('people', true)).toBe('A personal account is just for you. To add people, upgrade it to Team in Settings → Plan.')
    for (const feature of ['bookingPages', 'severalLengths', 'reminders', 'emails', 'bookingLimits', 'cancelPolicy', 'afterBooking', 'anyHours', 'measuring', 'templates', 'routing', 'zoom', 'brandColor', 'clientLinks', 'oneOffs', 'polls', 'contacts', 'selling'] as const) {
      expect(upgradeMessage(feature, true)).not.toMatch(/Team/)
      expect(upgradeMessage(feature, false)).not.toMatch(/Pro\b/)
    }
  })
})
