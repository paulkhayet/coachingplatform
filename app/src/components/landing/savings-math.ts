import { PRO, seatsCents } from '@/lib/billing/plans'

// What paying once saves (D-183). These are ordinary prices for scheduling plans in December 2026, paid by the year: about
// $10 a month for one person, and $16 a month for each person on a team. Some of them have a free plan too, as we do, and
// one costs less than Pro once, so the page says what a subscription adds up to and never that we're the cheapest.

export const MONTHLY = { one: 1000, teamPerson: 1600 }

/** The month by which a subscription for one person has cost more than Pro. */
export const PASSES_PRO_IN = Math.floor(PRO.cents / MONTHLY.one) + 1

/** What each has cost after so many years. */
export const afterYears = (years: number) => ({ years, subscription: years * 12 * MONTHLY.one, pro: PRO.cents })

export const teamFor = (people: number) => ({ people, once: seatsCents(0, people), aYear: people * 12 * MONTHLY.teamPerson })
