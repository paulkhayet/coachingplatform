import { formatCents } from './money'

// What a discount code does to a price (D-171). Pure, so the guest's form can show the new price before they pay.

/** Exactly one of these is set. */
export interface Discount { percentOff: number | null; amountOffCents: number | null }
/** A code a guest can use, as their form knows it. */
export type AppliedCode = Discount & { code: string }

/** The least a card can be charged. Whatever is left below that, they don't pay. */
const LEAST_CENTS = 50

/** What's left to pay, and what came off. With nothing left it's free. */
export function afterDiscount(priceCents: number, { percentOff, amountOffCents }: Discount): { price: number; off: number } {
  const cut = percentOff !== null ? Math.round((priceCents * percentOff) / 100) : amountOffCents ?? 0
  const left = Math.max(0, priceCents - cut)
  const price = left < LEAST_CENTS ? 0 : left
  return { price, off: priceCents - price }
}

export const offText = ({ percentOff, amountOffCents }: Discount) => `${percentOff !== null ? `${percentOff}%` : formatCents(amountOffCents ?? 0)} off`

/** How a code is kept, however someone types it. */
export const cleanCode = (typed: string) => typed.replace(/\s+/g, '').toUpperCase().slice(0, 40)
