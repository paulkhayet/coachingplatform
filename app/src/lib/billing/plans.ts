// schedulefa.st plans (D-044, D-067–D-069, D-072, D-083). Shared by the pricing page, Settings and the server.
// Personal accounts are Free or Pro (paid once); businesses are Free, Solo or Team (subscriptions).

export type PaidPlan = 'solo' | 'team'
export type PlanId = 'free' | 'pro' | PaidPlan
export type BillingInterval = 'year' | 'month'

export const PAID_PLANS: Record<PaidPlan, { name: string; perPerson: boolean; cents: Record<BillingInterval, number> }> = {
  // The one place prices are set. The landing page, Settings and Stripe Checkout all read these; if a
  // price changes here, the next checkout creates the new Stripe price (existing subscribers keep theirs).
  // Per person (team) or per workspace (solo); `year` is the whole yearly bill.
  solo: { name: 'Solo', perPerson: false, cents: { year: 12000, month: 1200 } },
  team: { name: 'Team', perPerson: true, cents: { year: 18000, month: 1700 } },
}

/** Pro for personal accounts (D-083): one payment, no renewal. Change the price here and nowhere else. */
export const PRO = { name: 'Pro', cents: 4900, lookupKey: 'schedulefast_pro_lifetime' }

/** What Pro adds to a personal account, in the order it's shown. Has to match `planLimits`. */
export const FREE_VS_PRO: { feature: string; free: string; pro: string }[] = [
  { feature: 'Event types', free: '1 active', pro: 'Unlimited' },
  { feature: 'Emails to guests', free: 'Confirmations', pro: 'Confirmations and day-before reminders' },
  { feature: 'Your own questions for guests', free: 'No', pro: 'Yes' },
  { feature: '“Powered by schedulefa.st”', free: 'Shown', pro: 'Removed' },
]

/** Stripe lookup key for a plan's price, so the same prices are found in test and live mode. */
export const priceLookupKey = (plan: PaidPlan, interval: BillingInterval) => `schedulefast_${plan}_${interval}`

export function planFromLookupKey(key: string | null | undefined): { plan: PaidPlan; interval: BillingInterval } | null {
  const m = /^schedulefast_(solo|team)_(year|month)$/.exec(key ?? '')
  return m ? { plan: m[1] as PaidPlan, interval: m[2] as BillingInterval } : null
}

/** The most people a Team subscription can be bought for in the app (workspace_subscriptions allows 1,000). */
export const MAX_TEAM_SEATS = 500

/**
 * How many Team seats to bill: what the owner chose, but never fewer than the people already on the team
 * (everyone on a Team counts, D-072) and always a whole number in range. Null when the input isn't a number.
 */
export function teamSeats(chosen: unknown, people: number): number | null {
  const n = typeof chosen === 'string' ? Number(chosen.trim()) : typeof chosen === 'number' ? chosen : Number.NaN
  if (!Number.isInteger(n) || n < 1) return null
  return Math.min(MAX_TEAM_SEATS, Math.max(n, people, 1))
}

/** The bill for a plan, in cents: Team is per person; Solo is one price. */
export function planTotalCents(plan: PaidPlan, interval: BillingInterval, seats = 1) {
  return PAID_PLANS[plan].cents[interval] * (PAID_PLANS[plan].perPerson ? Math.max(1, seats) : 1)
}

/** Stripe statuses that keep paid features on. Past due keeps them while Stripe retries the card. */
export const PAID_STATUSES = new Set(['active', 'trialing', 'past_due'])

export interface PlanLimits {
  /** How many people can be on the team (active members). */
  people: number
  /** Active booking pages; null = unlimited. */
  bookingPages: number | null
  paidCalls: boolean
  zoom: boolean
  /** Clients, packages and credits, client files. */
  clients: boolean
  /** Reminder emails to guests before their call (confirmations are sent on every plan). */
  reminders: boolean
  /** The team dashboard (D-074): intake, assignments, the attention queue and finances. */
  teamDashboard: boolean
  /** The host's own questions on the booking form (D-083). The optional note is on every plan. */
  customQuestions: boolean
  /** Leaves “Powered by schedulefa.st” off booking pages and guest emails (D-083). */
  hideBranding: boolean
}

/**
 * What a workspace can do on each plan (D-072). Limits stop creating more; nothing existing breaks. The
 * coaching parts also need the workspace's coaching switch (D-077).
 */
export function planLimits(plan: PlanId, seats = 1, coaching = true): PlanLimits {
  const limits = limitsFor(plan, seats)
  return coaching ? limits : { ...limits, clients: false, teamDashboard: false }
}

function limitsFor(plan: PlanId, seats: number): PlanLimits {
  if (plan === 'free') return { people: 1, bookingPages: 1, paidCalls: false, zoom: false, clients: false, reminders: false, teamDashboard: false, customQuestions: false, hideBranding: false }
  const paid = { bookingPages: null, reminders: true, customQuestions: true, hideBranding: true }
  if (plan === 'pro') return { ...paid, people: 1, paidCalls: false, zoom: false, clients: false, teamDashboard: false }
  if (plan === 'solo') return { ...paid, people: 1, paidCalls: true, zoom: true, clients: true, teamDashboard: false }
  return { ...paid, people: Math.max(1, seats), paidCalls: true, zoom: true, clients: true, teamDashboard: true }
}

export const FREE_PLAN_SUMMARY = 'One person, one active event type, free calls. Guests get confirmation emails; reminder emails and your own questions are on Solo and Team.'

/** Shown wherever a paid feature is blocked on the free plan. */
export const UPGRADE_MESSAGES = {
  bookingPages: 'The free plan includes one active event type. Upgrade to Solo or Team for more.',
  paidCalls: 'Paid calls need the Solo or Team plan. Upgrade in Settings → Subscription.',
  zoom: 'Zoom meetings need the Solo or Team plan. Upgrade in Settings → Subscription.',
  clients: 'Clients, packages and files need the Solo or Team plan. Upgrade in Settings → Subscription.',
  people: 'Adding people needs the Team plan. Upgrade in Settings → Subscription.',
  teamDashboard: 'The team dashboard needs the Team plan. Upgrade in Settings → Subscription.',
  customQuestions: 'Your own questions need the Solo or Team plan. Remove them to save, or upgrade in Settings → Subscription.',
} as const

/** The same for personal accounts, which have Pro instead (D-083). */
const PERSONAL_MESSAGES: Partial<Record<keyof typeof UPGRADE_MESSAGES, string>> = {
  bookingPages: 'The free plan includes one active event type. Turn the other one off, save this one turned off, or get Pro in Settings → Plan.',
  customQuestions: 'Your own questions are part of Pro. Remove them to save, or get Pro in Settings → Plan.',
  paidCalls: 'Personal accounts can’t take payments for bookings yet.',
  zoom: 'Personal accounts can’t use Zoom yet. Choose another place to meet.',
  people: 'A personal account is just for you, so it can’t have a team.',
}

export const upgradeMessage = (feature: keyof typeof UPGRADE_MESSAGES, personal: boolean): string =>
  (personal && PERSONAL_MESSAGES[feature]) || UPGRADE_MESSAGES[feature]

/** Dollars, without cents when whole: 10 → "10", 12.5 → "12.50". */
export function formatDollars(dollars: number) {
  return Number.isInteger(dollars) ? String(dollars) : dollars.toFixed(2)
}

/** What the plan costs per month (per person for Team) on each billing interval, in dollars. */
export function monthlyDollars(plan: PaidPlan, interval: BillingInterval) {
  const cents = PAID_PLANS[plan].cents[interval]
  return (interval === 'year' ? cents / 12 : cents) / 100
}

/** The yearly bill in dollars (per person for Team). */
export const yearlyDollars = (plan: PaidPlan) => PAID_PLANS[plan].cents.year / 100

/** The biggest saving from paying yearly across the paid plans, as a whole percentage. */
export function bestYearlySaving() {
  const savings = (Object.keys(PAID_PLANS) as PaidPlan[]).map((plan) => 1 - PAID_PLANS[plan].cents.year / (PAID_PLANS[plan].cents.month * 12))
  return Math.round(Math.max(0, ...savings) * 100)
}

export function formatPlanPrice(plan: PaidPlan, interval: BillingInterval) {
  return `$${formatDollars(monthlyDollars(plan, interval))}/month${PAID_PLANS[plan].perPerson ? ' per person' : ''}${interval === 'year' ? ', billed yearly' : ''}`
}
