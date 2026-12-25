import { MINUTES_PER_DAY } from './slots'

// What people type into a time field (D-110), like "9", "9:15 am", "5p", "17:30" or "noon".

/** 540 → "9:00 AM". The end of a day is midnight. */
export function clockLabel(minutes: number) {
  const hour = Math.floor(minutes / 60) % 24
  return `${hour % 12 || 12}:${String(minutes % 60).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`
}

/**
 * Minutes into the day, or null if it isn't a time. Without am or pm it's a guess: after `after` for the end of a
 * range, and otherwise in the working day, so 9 is the morning and 2 the afternoon.
 */
export function readTime(typed: string, after?: number): number | null {
  const text = typed.trim().toLowerCase().replace(/\./g, '')
  const midnight = after === undefined ? 0 : MINUTES_PER_DAY
  if (text === 'noon' || text === 'midday') return 720
  if (text === 'midnight') return midnight
  const m = /^(\d{1,2})(?::?(\d{2}))?\s*(a|p|am|pm)?$/.exec(text)
  if (!m) return null
  const [, h, min = '0', half] = m
  const hour = Number(h)
  const minute = Number(min)
  if (minute > 59 || hour > 24 || (hour === 24 && minute > 0) || (half && (hour < 1 || hour > 12))) return null
  if (hour === 24) return midnight
  if (half) {
    const at = ((hour % 12) + (half[0] === 'p' ? 12 : 0)) * 60 + minute
    return at === 0 ? midnight : at
  }
  // 0:30, 09:00 and 17:30 only make sense on a 24-hour clock.
  if (hour === 0 || hour > 12 || h.startsWith('0')) return hour * 60 + minute || midnight
  const morning = (hour % 12) * 60 + minute
  if (after !== undefined) return morning > after ? morning : morning + 720
  return hour >= 7 && hour < 12 ? morning : morning + 720
}
