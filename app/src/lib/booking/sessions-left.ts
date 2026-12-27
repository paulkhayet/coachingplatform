// How a client link (D-137) says what's left on it, on its page, in the app and in emails.

export const MAX_SESSIONS = 100

/** Both are null when there's no limit (D-138). */
export interface SessionsLeft {
  left: number | null
  total: number | null
}

/** "1 session", "8 sessions" */
export const sessionsText = (n: number) => `${n} ${n === 1 ? 'session' : 'sessions'}`

/** "5 of 8 sessions left" */
export function leftText({ left, total }: SessionsLeft) {
  if (total === null || left === null) return 'No limit on sessions'
  if (total === 1) return left ? '1 session left' : 'Your session is booked'
  return left ? `${left} of ${total} sessions left` : `All ${total} sessions are booked`
}

/** The day before `until`, which is the moment it's over: "March 31, 2027". */
export const lastDayText = (until: Date, timeZone: string) => new Intl.DateTimeFormat('en-US', { timeZone, dateStyle: 'long' }).format(new Date(until.getTime() - 1))
