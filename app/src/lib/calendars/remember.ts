import type { Interval } from '@/lib/slots'

const DAY_MS = 24 * 3600_000
const REMEMBER_MS = 60_000
type ReadBusy = (accountId: string, calendarIds: string[], from: Date, to: Date) => Promise<Interval[]>

/**
 * Remembers busy times for a minute in this server's memory, so a busy booking page asks someone's calendar about once
 * a minute instead of once a visit (D-079). Only for showing times: always read afresh to accept a booking.
 * Covers whole days, so visits moments apart ask the same question; the extra hours do no harm.
 */
export function rememberBusy(read: ReadBusy) {
  const remembered = new Map<string, { at: number; busy: Promise<Interval[]> }>()
  return {
    recentBusyTimes(accountId: string, calendarIds: string[], from: Date, to: Date): Promise<Interval[]> {
      const now = Date.now()
      for (const [key, entry] of remembered) if (now - entry.at >= REMEMBER_MS) remembered.delete(key)
      const start = Math.floor(from.getTime() / DAY_MS) * DAY_MS
      const end = Math.ceil(to.getTime() / DAY_MS) * DAY_MS
      const key = [accountId, start, end, ...[...calendarIds].sort()].join('|')
      const known = remembered.get(key)
      if (known) return known.busy
      const busy = read(accountId, calendarIds, new Date(start), new Date(end))
      remembered.set(key, { at: now, busy })
      // A failure isn't an answer: ask again next time.
      busy.catch(() => { if (remembered.get(key)?.busy === busy) remembered.delete(key) })
      return busy
    },
    /** Their calendar has changed, or was just read afresh, so stop showing what we remembered. */
    forgetBusyTimes(accountId: string) {
      for (const key of remembered.keys()) if (key.startsWith(`${accountId}|`)) remembered.delete(key)
    },
  }
}
