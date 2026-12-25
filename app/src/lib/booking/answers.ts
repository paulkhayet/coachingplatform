// Answering a request (D-105), in the app or from an email.

/** The longest a request waits. It always runs out before the meeting (see answerBy). */
export const ANSWER_DAYS = 3

export const noteFrom = (formData: FormData) => String(formData.get('note') ?? '').trim()
export const NOTE_TOO_LONG = 'Keep the message under 500 characters.'
export const ANSWERED = 'This request isn’t waiting for an answer any more. Refresh the page to see what happened.'
export const NO_PAYMENTS = 'This costs money to book, and Stripe isn’t ready to take payments. Set it up in Settings → Integrations, then accept.'
