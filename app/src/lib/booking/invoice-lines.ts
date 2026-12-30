import { z } from 'zod'
import type { InvoiceLine } from '@/db/schema'
import { formatCents, parseDollars } from './money'

// What's on an invoice (D-174). Pure, so the form can add it up as it's typed.

export const MAX_LINES = 20
/** The most an invoice can be for. */
export const MOST_INVOICE_CENTS = 5_000_000
/** When it can be due, in days. */
export const DUE_IN = [0, 7, 14, 30, 60] as const

/** A line as it's typed. */
export interface TypedLine { what: string; quantity: string; price: string }

export const lineCents = (l: Pick<InvoiceLine, 'quantity' | 'cents'>) => Math.round(l.quantity * l.cents)
export const totalOf = (lines: InvoiceLine[]) => lines.reduce((sum, l) => sum + lineCents(l), 0)

/** What a typed line comes to so far, or null while it doesn't add up. */
export function typedCents({ quantity, price }: TypedLine): number | null {
  const [n, cents] = [Number(quantity.trim() || Number.NaN), parseDollars(price)]
  return cents !== null && Number.isFinite(cents) && Number.isFinite(n) && n > 0 ? Math.round(n * cents) : null
}

const typed = z.array(z.object({ what: z.string(), quantity: z.string(), price: z.string() })).max(MAX_LINES)

/** Reads the lines as the form sends them. Blank ones are left out. */
export function readLines(sent: unknown): { lines: InvoiceLine[] } | { problem: string } {
  const rows = typed.safeParse(sent)
  if (!rows.success) return { problem: `Add up to ${MAX_LINES} things` }
  const lines: InvoiceLine[] = []
  for (const row of rows.data) {
    const what = row.what.trim()
    if (!what && !row.price.trim()) continue
    if (!what) return { problem: 'Say what each amount is for' }
    if (what.length > 200) return { problem: 'Use at most 200 characters for each thing' }
    const quantity = Number(row.quantity.trim() || Number.NaN)
    if (!(quantity > 0 && quantity <= 10_000) || Math.round(quantity * 100) !== +(quantity * 100).toFixed(6)) return { problem: `Enter how many for “${what}”, like 1 or 1.5` }
    const cents = parseDollars(row.price)
    if (cents === null || !Number.isFinite(cents)) return { problem: `Enter a price for “${what}”, like 45 or 45.50` }
    lines.push({ what, quantity, cents })
  }
  if (!lines.length) return { problem: 'Add at least one thing they’re paying for' }
  const total = totalOf(lines)
  if (total < 50 || total > MOST_INVOICE_CENTS) return { problem: `An invoice can be from $0.50 to ${formatCents(MOST_INVOICE_CENTS)}` }
  return { lines }
}

/** "Design work", or "Design work (1.5 × $80)" */
export const lineText = (l: InvoiceLine) => (l.quantity === 1 ? l.what : `${l.what} (${l.quantity} × ${formatCents(l.cents)})`)
