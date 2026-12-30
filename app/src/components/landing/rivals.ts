import { seatsCents } from '@/lib/billing/plans'

// What other schedulers charge by subscription, for the home page (D-184). Read on their own pricing pages on the day in
// CHECKED: calendly.com/pricing, cal.com/pricing, savvycal.com/pricing. Look again before changing the day, and whenever Pro
// or Team changes. For each it's the cheapest plan that keeps its name off booking pages, as Pro does, and for a team, one
// that can also share bookings out between people. Prices are the lower ones, for paying by the year.

export const CHECKED = 'December 30, 2026'
export const YEARS = 3

const RIVALS: { name: string; one: string; team: string; aYear: (people: number) => number }[] = [
  // $10 a month, or $16 for each person on a team.
  { name: 'Calendly', one: 'Standard', team: 'Teams', aYear: (people) => (people === 1 ? 12000 : people * 19200) },
  // $12 a month for each person. Its free plan, for one person, shows its name.
  { name: 'Cal.com', one: 'Teams', team: 'Teams', aYear: (people) => people * 14400 },
  // $200 a year for each person. Basic, at $120, shows its name and can't take payments.
  { name: 'SavvyCal', one: 'Premium', team: 'Premium', aYear: (people) => people * 20000 },
]

export interface Cost { name: string; plan: string; ours: boolean; /** Once for us, every year for them. */ cents: number; total: number }

/** What everyone costs for so many people, the least first. */
export function costsFor(people: number, years = YEARS): Cost[] {
  const once = seatsCents(0, people)
  return [
    { name: 'schedulefa.st', plan: people === 1 ? 'Pro' : 'Team', ours: true, cents: once, total: once },
    ...RIVALS.map((r) => ({ name: r.name, plan: people === 1 ? r.one : r.team, ours: false, cents: r.aYear(people), total: r.aYear(people) * years })),
  ].sort((a, b) => a.total - b.total)
}
