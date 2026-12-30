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

/** The fewest people an account can be upgraded to Team for (D-133): with one, Pro does everything Team does. */
export const MIN_UPGRADE_SIZE = 2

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
  /** Reminder emails to guests, when and with what words the host chooses (D-104). Confirmations are sent on every plan. */
  reminders: boolean
  /** The most bookings in a week or a month (D-160). A most per day is on every plan. */
  bookingLimits: boolean
  /** The host's own cancellation policy (D-161), and what guests see after booking (D-162). */
  guestExtras: boolean
  /** Booking for a guest outside the usual hours (D-163). In them, it's on every plan. */
  anyHours: boolean
  /** Event types where guests choose from several lengths (D-100). */
  severalLengths: boolean
  /** Links with a set number of sessions for one client (D-137). */
  clientLinks: boolean
  /** Links for a single meeting (D-167). */
  oneOffs: boolean
  /** Offering times to several people, then booking the one that suits most (D-170). */
  polls: boolean
  /** Open times to paste into an email, each a link that books it (D-168). */
  emailTimes: boolean
  /** Everyone who has booked, with private notes (D-169). */
  contacts: boolean
  /** Packages (D-172), payment links (D-173), invoices (D-174) and discount codes (D-171). Charging for event types is on every plan. */
  selling: boolean
  /** Telling their own software about bookings (D-175). */
  webhooks: boolean
  /** The Analytics page (D-145). */
  analytics: boolean
  /** Leaves “Powered by schedulefa.st” off booking pages and guest emails (D-083). */
  hideBranding: boolean
  /** Their own Google Analytics and Meta Pixel on their booking pages (D-164). */
  measuring: boolean
  /** The host's own color on booking pages, embeds and guest emails (D-108). */
  brandColor: boolean
}

/**
 * Client links: hidden from D-139 until packages needed them (D-172), since a package's buyer books with one. Set to false,
 * this hides their tab and pages and stops new ones, though links already made, and packages, still work.
 */
export const CLIENT_LINKS: boolean = true

/** What an account can do on each plan (D-072). Limits stop creating more; nothing existing breaks. */
export function planLimits(plan: PlanId, seats = 1): PlanLimits {
  if (plan === 'free') return { people: 1, bookingPages: 1, feePercent: FREE_FEE_PERCENT, zoom: false, reminders: false, bookingLimits: false, guestExtras: false, anyHours: false, severalLengths: false, clientLinks: false, oneOffs: false, polls: false, emailTimes: false, contacts: false, selling: false, webhooks: false, analytics: false, measuring: false, hideBranding: false, brandColor: false }
  return { people: plan === 'team' ? Math.max(1, seats) : 1, bookingPages: null, feePercent: 0, zoom: true, reminders: true, bookingLimits: true, guestExtras: true, anyHours: true, severalLengths: true, clientLinks: CLIENT_LINKS, oneOffs: true, polls: true, emailTimes: true, contacts: true, selling: true, webhooks: true, analytics: true, measuring: true, hideBranding: true, brandColor: true }
}

/** What paying adds, in the order it's shown on the Plan page. Has to match `planLimits`. */
export function planRows({ personal, zoom }: { personal: boolean; zoom: boolean }): { feature: string; free: string; paid: string }[] {
  return [
    ...(personal ? [] : [{ feature: 'People', free: 'Just you', paid: 'Everyone you have a seat for' }]),
    { feature: 'Event types', free: '1 active', paid: 'Unlimited' },
    ...(personal ? [] : [{ feature: 'Event types shared by several people', free: 'No', paid: 'Yes, guests get whoever is free, or choose who they meet' },
      { feature: 'Groups, each with its own booking page and administrator', free: 'No', paid: 'Yes, as many as you like' },
      { feature: 'Templates, to set an event type up once for several people', free: 'No', paid: 'Yes, as many as you like' },
      { feature: 'Routing forms, to send each guest to the right person', free: 'No', paid: 'Yes, as many as you like' }]),
    { feature: 'Charging for bookings, with your own US Stripe account', free: `Yes, and we keep ${FREE_FEE_PERCENT}%`, paid: 'Yes, and we keep nothing' },
    { feature: 'Packages: several sessions for one price', free: 'No', paid: 'Yes, and each buyer gets a link to book them' },
    { feature: 'Payment links, to be paid without a booking', free: 'No', paid: 'Yes, as many as you like' },
    { feature: 'Invoices, paid online', free: 'No', paid: 'Yes, as many as you like' },
    { feature: 'Discount codes', free: 'No', paid: 'Yes, as many as you like' },
    ...(zoom ? [{ feature: 'A Zoom link for each booking', free: 'No', paid: 'Yes' }] : []),
    { feature: 'Emails to guests', free: 'Confirmations', paid: 'Confirmations, reminders and follow-ups, when you choose' },
    { feature: 'A limit on how many bookings you take', free: 'In a day', paid: 'In a day, a week or a month, for one event type or everything you do' },
    { feature: 'After guests book', free: 'Our confirmation page', paid: 'Your own page, or your links on ours' },
    { feature: 'Booking for a guest yourself', free: 'In your usual hours', paid: 'Any time you’re free, in your usual hours or not' },
    { feature: 'Your own cancellation policy', free: 'No', paid: 'Yes, on booking pages and in emails' },
    { feature: 'Event types where guests choose the length', free: 'No', paid: 'Yes, and each length can have its own price' },
    { feature: 'One-off meetings, with a link that works once', free: 'No', paid: 'Yes, as many as you like' },
    { feature: 'Meeting polls, to find a time that suits several people', free: 'No', paid: 'Yes, as many as you like' },
    { feature: 'Open times to paste into an email', free: 'No', paid: 'Yes, and each one is a link that books it' },
    ...(CLIENT_LINKS ? [{ feature: 'Client links, each with its own settings and number of sessions', free: 'No', paid: 'Yes, as many as you like' }] : []),
    { feature: 'Contacts', free: 'No', paid: 'Yes: everyone who has booked, what they’ve booked, and your private notes' },
    { feature: 'Analytics', free: 'No', paid: `Yes: visitors, how many book, and your most popular times${personal ? '' : ', for the team and each person'}` },
    { feature: 'Webhooks, to tell your own software about bookings', free: 'No', paid: 'Yes' },
    { feature: 'Your own Google Analytics and Meta Pixel on booking pages', free: 'No', paid: 'Yes, and guests are asked first where they have to be' },
    { feature: 'Your own color on booking pages and emails', free: 'No', paid: 'Yes' },
    { feature: '“Powered by schedulefa.st”', free: 'Shown', paid: 'Removed' },
  ]
}

/** What's in the way on the free plan, and what to do about it apart from paying. */
const BLOCKED = {
  bookingPages: ['The free plan includes one active event type.', 'Turn any others off,'],
  emails: ['Automatic emails are part of {plan}.', 'Remove the new ones to save,'],
  reminders: ['Reminder emails are part of {plan}.', 'Leave them as they were to save,'],
  bookingLimits: ['Weekly and monthly limits are part of {plan}.', 'Leave them blank to save,'],
  afterBooking: ['Choosing what guests see after booking is part of {plan}.', 'Go back to our confirmation page to save,'],
  cancelPolicy: ['Your own cancellation policy is part of {plan}.', 'Leave it blank to save,'],
  anyHours: ['Booking outside the usual hours is part of {plan}.', 'Choose one of the usual times,'],
  severalLengths: ['Offering several lengths is part of {plan}.', 'Offer just one to save,'],
  clientLinks: ['Client links are part of {plan}.', ''],
  oneOffs: ['One-off meetings are part of {plan}.', ''],
  polls: ['Meeting polls are part of {plan}.', ''],
  webhooks: ['Webhooks are part of {plan}.', ''],
  zapier: ['Zapier is part of {plan}.', ''],
  selling: ['Packages, payment links, invoices and discount codes are part of {plan}.', ''],
  contacts: ['Contacts are part of {plan}.', ''],
  zoom: ['Zoom links are part of {plan}.', 'Choose another place to meet,'],
  measuring: ['Google Analytics and Meta Pixel are part of {plan}.', ''],
  brandColor: ['Your own color is part of {plan}.', ''],
  people: ['Adding people is part of {plan}.', ''],
  groups: ['Groups are part of {plan}.', ''],
  templates: ['Templates are part of {plan}.', ''],
  routing: ['Routing forms are part of {plan}.', ''],
} as const

/** Shown wherever the free plan stops someone. Personal accounts are pointed at Pro, businesses at Team. */
export function upgradeMessage(feature: keyof typeof BLOCKED, personal: boolean): string {
  if (personal && feature === 'people') return 'A personal account is just for you. To add people, upgrade it to Team in Settings → Plan.'
  const plan = personal ? PRO.name : TEAM.name
  const [why, instead] = BLOCKED[feature]
  return `${why.replace('{plan}', plan)} ${instead ? `${instead} or get` : 'Get'} ${plan} in Settings → Plan.`
}
