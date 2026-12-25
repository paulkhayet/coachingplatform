import { z } from 'zod'
import { formatCents } from './policy'

// Event types whose guests choose how long to book (D-100). `lengths` holds the choices, shortest first, each with
// its own price; it's empty when there's one length, which is what `durationMinutes` and `priceCents` are for. With
// choices, those two repeat the first one, so everything that only asks "is this paid?" still gets it right.

export interface LengthOption {
  minutes: number
  priceCents: number | null
}

export const MAX_LENGTHS = 6

export const lengthsSchema = z
  .array(z.object({
    minutes: z.number('Enter each length in minutes').int('Lengths must be whole minutes').min(5, 'Lengths must be at least 5 minutes').max(480, 'Lengths can be at most 480 minutes'),
    priceCents: z.number('Enter prices like 45 or 45.50').int().min(50, 'Charge at least $0.50 for each length').max(1_000_000, 'Charge at most $10,000 for each length').nullable(),
  }))
  .max(MAX_LENGTHS, `Offer at most ${MAX_LENGTHS} lengths`)
  .superRefine((all, ctx) => {
    if (all.length === 1) ctx.addIssue({ code: 'custom', message: 'Add another length for guests to choose from, or offer just one' })
    if (new Set(all.map((o) => o.minutes)).size < all.length) ctx.addIssue({ code: 'custom', message: 'Two of these lengths are the same' })
    // A blank price next to others is more likely forgotten than free.
    if (all.some((o) => o.priceCents === null) && all.some((o) => o.priceCents !== null)) ctx.addIssue({ code: 'custom', message: 'Give every length a price, or leave them all blank' })
  })
  .transform((all) => all.toSorted((a, b) => a.minutes - b.minutes))

/** The choices as stored, or none if they're malformed. */
export function parseLengths(value: unknown): LengthOption[] {
  const parsed = lengthsSchema.safeParse(value)
  return parsed.success ? parsed.data : []
}

interface Lengths {
  durationMinutes: number
  priceCents: number | null
  lengths: unknown
}

/** What guests can book: every choice, or the event type's one length. Never empty. */
export function lengthOptions(page: Lengths): [LengthOption, ...LengthOption[]] {
  const [first, ...rest] = parseLengths(page.lengths)
  return first ? [first, ...rest] : [{ minutes: page.durationMinutes, priceCents: page.priceCents }]
}

/** The event type as if this were its only length, for booking it. */
export const pageForLength = <P extends Lengths>(page: P, option: LengthOption): P => ({ ...page, durationMinutes: option.minutes, priceCents: option.priceCents })

/** Whether `after` offers something `before` didn't, a new price included. */
export const addsLengths = (before: LengthOption[], after: LengthOption[]) => after.some((a) => !before.some((b) => b.minutes === a.minutes && b.priceCents === a.priceCents))

/** "30 minutes", or "15, 30 or 60 minutes". `unit` for tight spots, e.g. "min". */
export function lengthText(options: LengthOption[], unit = 'minutes') {
  return `${new Intl.ListFormat('en-GB', { type: 'disjunction' }).format(options.map((o) => String(o.minutes)))} ${unit}`
}

/** "$45", or "$45–$90" when it depends on the length. Null when it's free. */
export function priceText(options: LengthOption[]) {
  const prices = options.flatMap((o) => o.priceCents ?? [])
  if (!prices.length) return null
  const [low, high] = [Math.min(...prices), Math.max(...prices)]
  return low === high ? formatCents(low) : `${formatCents(low)}–${formatCents(high)}`
}
