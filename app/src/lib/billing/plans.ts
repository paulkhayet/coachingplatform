// schedulefa.st plans (D-083, D-086). Everyone starts on Free. A personal account can get Pro, and a business
// can get Team, which has a seat for each person. Both are paid for once. Shared by the landing page, Settings
// and the server.

export type PlanId = 'free' | 'pro' | 'team'

// The one place prices are set, in cents. If one changes here, the next checkout creates the new Stripe price.

/** Pro for personal accounts: one payment, no renewal. */
export const PRO = { name: 'Pro', cents: 4900, lookupKey: 'schedulefast_pro_lifetime' }

/** Team for businesses: one payment per person. The first person costs the same as Pro, and everyone after that less. */
export const TEAM = {
  name: 'Team',
  first: { cents: 4900, lookupKey: 'schedulefast_team_first_lifetime' },
  extra: { cents: 2400, lookupKey: 'schedulefast_team_extra_lifetime' },
}

/** What we keep of each payment guests make to an account on Free, in percent (D-124). Pro and Team keep it all. */
export const FREE_FEE_PERCENT = 1

/** Our share of one payment, in cents. Rounded down, so it's never more than the percentage we show. */
export const feeCents = (cents: number, percent: number) => Math.floor((cents * percent) / 100)

/** The most seats one purchase can be for (licenses_seats allows no more). */
export const MAX_TEAM_SEATS = 500

/** What a team with `have` seats pays to have `want`, in cents. Only its very first seat is at the first-person price. */
export function seatsCents(have: number, want: number) {
  const adding = Math.max(0, want - have)
  if (!adding) return 0
  return have > 0 ? adding * TEAM.extra.cents : TEAM.first.cents + (adding - 1) * TEAM.extra.cents
}

/**
 * The team size someone asked for: a whole number, but never fewer than the people already on the team, since
 * everyone on it needs a seat. Null when it isn't a number.
 */
export function chosenSeats(input: unknown, people: number): number | null {
  const n = typeof input === 'string' ? Number(input.trim()) : typeof input === 'number' ? input : Number.NaN
  if (!Number.isInteger(n) || n < 1) return null
  return Math.min(MAX_TEAM_SEATS, Math.max(n, people))
}

export interface PlanLimits {
  /** How many people can be on the team (active members). */
  people: number
  /** Active event types; null = unlimited. */
  bookingPages: number | null
  /** What we keep of each payment from guests, in percent (D-124). Charging for bookings is on every plan. */
  feePercent: number
  zoom: boolean
  /** Clients, packages and credits, client files. */
  clients: boolean
  /** Reminder emails to guests, when and with what words the host chooses (D-104). Confirmations are sent on every plan. */
  reminders: boolean
  /** The team dashboard (D-074): intake, assignments, the attention queue and finances. */
  teamDashboard: boolean
  /** The host's own questions on the booking form (D-083). The optional note is on every plan. */
  customQuestions: boolean
  /** Event types where guests choose from several lengths (D-100). */
  severalLengths: boolean
  /** Leaves “Powered by schedulefa.st” off booking pages and guest emails (D-083). */
  hideBranding: boolean
  /** The host's own color on booking pages, embeds and guest emails (D-108). */
  brandColor: boolean
}

/**
 * What an account can do on each plan (D-072). Limits stop creating more; nothing existing breaks. The
 * coaching parts also need the workspace's coaching switch (D-077).
 */
export function planLimits(plan: PlanId, seats = 1, coaching = true): PlanLimits {
  if (plan === 'free') return { people: 1, bookingPages: 1, feePercent: FREE_FEE_PERCENT, zoom: false, clients: false, reminders: false, teamDashboard: false, customQuestions: false, severalLengths: false, hideBranding: false, brandColor: false }
  const team = plan === 'team'
  return {
    people: team ? Math.max(1, seats) : 1, bookingPages: null, feePercent: 0, zoom: true, reminders: true, customQuestions: true, severalLengths: true, hideBranding: true, brandColor: true,
    clients: team && coaching, teamDashboard: team && coaching,
  }
}

/** What paying adds, in the order it's shown on the Plan page. Has to match `planLimits`. */
export function planRows({ personal, zoom }: { personal: boolean; zoom: boolean }): { feature: string; free: string; paid: string }[] {
  return [
    ...(personal ? [] : [{ feature: 'People', free: 'Just you', paid: 'Everyone you have a seat for' }]),
    { feature: 'Event types', free: '1 active', paid: 'Unlimited' },
    ...(personal ? [] : [{ feature: 'Event types shared by several people', free: 'No', paid: 'Yes, guests get whoever is free' }]),
    { feature: 'Charging for bookings, with your own Stripe', free: `Yes, and we keep ${FREE_FEE_PERCENT}%`, paid: 'Yes, and we keep nothing' },
    ...(zoom ? [{ feature: 'A Zoom link for each booking', free: 'No', paid: 'Yes' }] : []),
    { feature: 'Emails to guests', free: 'Confirmations', paid: 'Confirmations, and up to three reminders when you choose' },
    { feature: 'Your own questions for guests', free: 'No', paid: 'Yes' },
    { feature: 'Event types where guests choose the length', free: 'No', paid: 'Yes, and each length can have its own price' },
    { feature: 'Your own color on booking pages and emails', free: 'No', paid: 'Yes' },
    { feature: '“Powered by schedulefa.st”', free: 'Shown', paid: 'Removed' },
  ]
}

/** What's in the way on the free plan, and what to do about it apart from paying. */
const BLOCKED = {
  bookingPages: ['The free plan includes one active event type.', 'Turn the other one off, save this one turned off,'],
  customQuestions: ['Your own questions are part of {plan}.', 'Remove them to save,'],
  reminders: ['Reminder emails are part of {plan}.', 'Leave them as they were to save,'],
  severalLengths: ['Offering several lengths is part of {plan}.', 'Offer just one to save,'],
  zoom: ['Zoom links are part of {plan}.', 'Choose another place to meet,'],
  brandColor: ['Your own color is part of {plan}.', ''],
  people: ['Adding people is part of {plan}.', ''],
  clients: ['Clients, packages and files are part of {plan}.', ''],
  teamDashboard: ['The team dashboard is part of {plan}.', ''],
} as const

/** Shown wherever the free plan stops someone. Personal accounts are pointed at Pro, businesses at Team. */
export function upgradeMessage(feature: keyof typeof BLOCKED, personal: boolean): string {
  if (personal && feature === 'people') return 'A personal account is just for you, so it can’t have a team.'
  const plan = personal ? PRO.name : TEAM.name
  const [why, instead] = BLOCKED[feature]
  return `${why.replace('{plan}', plan)} ${instead ? `${instead} or get` : 'Get'} ${plan} in Settings → Plan.`
}
