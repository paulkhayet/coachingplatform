// Money as people read and write it. Needs nothing from the server, so any page can load it.

export function formatCents(cents: number) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: cents % 100 === 0 ? 0 : 2 }).format(cents / 100)
}

/** "45", "45.5", "$45.00" → 4500 / 4550. Returns null for blank (free) and NaN for nonsense. */
export function parseDollars(input: string): number | null {
  const cleaned = input.replace(/[$,\s]/g, '')
  if (!cleaned) return null
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return Number.NaN
  return Math.round(Number(cleaned) * 100)
}
