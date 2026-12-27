// How a client link (D-137) says what's left on it, on its page, in the app and in emails.

export const MAX_SESSIONS = 100

export interface SessionsLeft {
  left: number
  total: number
}

/** "1 session", "8 sessions" */
export const sessionsText = (n: number) => `${n} ${n === 1 ? 'session' : 'sessions'}`

/** "5 of 8 sessions left" */
export function leftText({ left, total }: SessionsLeft) {
  if (total === 1) return left ? '1 session left' : 'Your session is booked'
  return left ? `${left} of ${total} sessions left` : `All ${total} sessions are booked`
}
