import { MAX_LOOKAHEAD_DAYS } from './when'

// Counting what people said to a poll (D-170). Safe to use in the browser.

/** The most times a poll can offer, and the most people who can answer it: as many as a group event has room for. */
export const MAX_POLL_TIMES = 30
export const MAX_VOTERS = 50

export interface Vote { id: string; name: string; email: string; times: string[] }

/** The starts someone picked, in order and once each, or what's wrong with them. */
export function readPollTimes(value: unknown, now: Date): { times: string[]; error?: undefined } | { times?: undefined; error: string } {
  const all = Array.isArray(value) ? value.map((v) => new Date(typeof v === 'string' ? v : Number.NaN)) : []
  if (!all.length || all.some((t) => Number.isNaN(t.getTime()))) return { error: 'Pick at least one time' }
  const times = [...new Set(all.map(Number))].sort((a, b) => a - b)
  if (times.length > MAX_POLL_TIMES) return { error: `Pick at most ${MAX_POLL_TIMES} times` }
  if (times[0] <= now.getTime()) return { error: 'One of these times has passed. Take it out to save.' }
  if (times[times.length - 1] > now.getTime() + MAX_LOOKAHEAD_DAYS * 86_400_000) return { error: `Pick times in the next ${MAX_LOOKAHEAD_DAYS} days` }
  return { times: times.map((t) => new Date(t).toISOString()) }
}

export interface Tally { start: string; can: Vote[]; cannot: Vote[]; /** Nobody can make more of the others. Never when nobody can come. */ best: boolean }

/** For each time, who can make it and who can't. Only the times in `open` can be the best one. */
export function tally(times: string[], votes: Vote[], open: Set<string> = new Set(times)): Tally[] {
  const all = times.map((start) => ({ start, can: votes.filter((v) => v.times.includes(start)), cannot: votes.filter((v) => !v.times.includes(start)) }))
  const most = Math.max(0, ...all.filter((t) => open.has(t.start)).map((t) => t.can.length))
  return all.map((t) => ({ ...t, best: most > 0 && open.has(t.start) && t.can.length === most }))
}

/** "Everyone can make it", "3 of 5 can make it". */
export function canText(can: number, of: number) {
  if (!of) return 'No answers yet'
  if (!can) return 'Nobody can make it'
  if (can === of) return of === 1 ? '1 person can make it' : `All ${of} can make it`
  return `${can} of ${of} can make it`
}

/** "1 answer", "3 answers" */
export const answersText = (n: number) => (n ? `${n} ${n === 1 ? 'answer' : 'answers'}` : 'No answers yet')
