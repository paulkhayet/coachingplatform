import { formatCents } from '@/lib/booking/policy'
import { PRO, TEAM, chosenSeats, seatsCents } from './plans'

// The plan someone chose under Pricing on the home page (D-190). It goes through signing up in the address, by email or
// with Google, so they end up paying for what they picked. `team` is how many people, counting them.

export type WantedPlan = { plan: 'pro' } | { plan: 'team'; size: number }

export const CHECKOUT_PATH = '/checkout'

type Asked = { plan?: unknown; team?: unknown }

/** The plan an address asks for: ?plan=pro, or ?team=5. Null when it isn't one we sell. */
export function wantedPlan({ plan, team }: Asked): WantedPlan | null {
  if (plan === 'pro') return { plan: 'pro' }
  const size = typeof team === 'string' && team.trim() ? chosenSeats(team, 1) : null
  return size === null ? null : { plan: 'team', size }
}

const query = (wanted: WantedPlan) => (wanted.plan === 'pro' ? 'plan=pro' : `team=${wanted.size}`)

/** Where buying it starts, signed in or not. */
export const checkoutPath = (wanted: WantedPlan) => `${CHECKOUT_PATH}?${query(wanted)}`

/** Where someone makes the account it's for: their own, or a team's. */
export const accountForPlan = (wanted: WantedPlan) => (wanted.plan === 'pro' ? `/onboarding?personal=1&${query(wanted)}` : `/onboarding?another=1&${query(wanted)}`)

/** The same plan, found again in where they're going. */
export function planIn(next: string | undefined): WantedPlan | null {
  const [path, search] = next?.split('?') ?? []
  return path === CHECKOUT_PATH ? wantedPlan(Object.fromEntries(new URLSearchParams(search))) : null
}

/** What a new account pays for it. */
export function planCosts(wanted: WantedPlan) {
  if (wanted.plan === 'pro') return `${PRO.name} is ${formatCents(PRO.cents)}, once.`
  return `${TEAM.name} for ${wanted.size} ${wanted.size === 1 ? 'person' : 'people'} is ${formatCents(seatsCents(0, wanted.size))}, once.`
}

type Account = { businessId: string; kind: 'personal' | 'business'; role: string }

/**
 * Which of someone's accounts the plan is for. Pro is for a personal account and Team is for a business, and only its
 * owner can buy it. The one they're in comes first. Null when they have to make one.
 */
export function accountToUpgrade(wanted: WantedPlan, accounts: Account[], current?: string): Account | null {
  const owned = accounts.filter((a) => a.role === 'owner').sort((a, b) => Number(b.businessId === current) - Number(a.businessId === current))
  const kind = wanted.plan === 'pro' ? 'personal' : 'business'
  return owned.find((a) => a.kind === kind) ?? owned[0] ?? null
}
