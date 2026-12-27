import { reminderLabel } from './reminders'

// What an event type's folded settings say about themselves (D-112), from what's typed in the form right now.
// Anything half-typed reads as nothing, and the form says what's wrong with it when it's saved.

const number = (text: string) => (text.trim() === '' || !Number.isFinite(Number(text)) ? 0 : Math.max(0, Math.round(Number(text))))
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`
const list = (parts: string[]) => new Intl.ListFormat('en-GB').format(parts)
const sentence = (parts: string[]) => {
  const text = parts.filter(Boolean).join(', ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}
/** "4 hours’ notice", "1 day’s notice" */
const notice = (minutes: number) => {
  const label = reminderLabel(minutes)
  return `${label}${label.endsWith('s') ? '’' : '’s'} notice`
}

export interface Rules {
  minNoticeMinutes: string
  windowDays: string
  bufferBeforeMinutes: string
  bufferAfterMinutes: string
  maxPerDay: string
}

/** "4 hours’ notice, up to 30 days ahead, 10 minutes free after" */
export function rulesSummary(r: Rules) {
  const [notify, days, before, after, most] = [r.minNoticeMinutes, r.windowDays, r.bufferBeforeMinutes, r.bufferAfterMinutes, r.maxPerDay].map(number)
  return sentence([
    notify ? notice(notify) : 'no notice needed',
    days ? `up to ${count(days, 'day')} ahead` : '',
    before && after ? (before === after ? `${count(before, 'minute')} free before and after` : `${count(before, 'minute')} free before and ${after} after`)
      : before ? `${count(before, 'minute')} free before`
      : after ? `${count(after, 'minute')} free after` : '',
    most ? `at most ${most} a day` : '',
  ])
}

const SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** The days in a week that have hours: "weekdays", "every day", "Mon, Wed and Fri". */
export function daysText(days: number[]) {
  const on = [1, 2, 3, 4, 5, 6, 0].filter((d) => days.includes(d))
  if (on.length === 7) return 'every day'
  if (on.join() === '1,2,3,4,5') return 'weekdays'
  return on.length ? list(on.map((d) => SHORT[d])) : 'no days yet'
}

/** "One guest at a time, booked right away" */
export function guestsSummary({ places, others, accepts, listed = true }: { /** Blank unless it's a group event. */ places: string; others: boolean; /** Who has to say yes first, if anyone. */ accepts: string | null; /** Shown on their booking page (D-137). */ listed?: boolean }) {
  const hidden = listed ? '' : 'hidden from your booking page'
  if (places !== '') return sentence([`up to ${count(number(places), 'guest')} at a time`, hidden])
  return sentence([others ? 'one guest, who can bring others' : 'one guest at a time', accepts ? `${accepts} each booking` : 'booked right away', hidden])
}

/** "$45, refunded up to 24 hours before". Prices are as typed; blank ones are free. */
export function priceSummary(prices: string[], refundHours: string) {
  const amounts = prices.map((p) => Number(p.replace(/[$,\s]/g, ''))).filter((n) => n > 0)
  if (!amounts.length) return 'Free'
  const dollars = (n: number) => `$${n.toFixed(Number.isInteger(n) ? 0 : 2)}`
  const [low, high] = [Math.min(...amounts), Math.max(...amounts)]
  const hours = number(refundHours)
  return `${low === high ? dollars(low) : `${dollars(low)}–${dollars(high)}`}, refunded ${hours ? `up to ${count(hours, 'hour')} before` : 'until it starts'}`
}

/** "Name, email, 4 questions and a note" */
export const questionsSummary = (questions: number, note: boolean) => list(['Name', 'email', ...(questions ? [count(questions, 'question')] : []), ...(note ? ['a note'] : [])])

/** "1 day and 1 hour before" */
export const remindersSummary = (minutes: number[]) => (minutes.length ? `${list([...minutes].sort((a, b) => b - a).map(reminderLabel))} before` : 'None')
