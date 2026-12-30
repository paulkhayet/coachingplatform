import { siteOf, webAddress } from './after-booking'
import { whenLabel, type AutoEmail } from './auto-emails'
import { MOST_FIELDS } from './limits'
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
  maxPerWeek: string
  maxPerMonth: string
}

/** "4 hours’ notice, up to 30 days ahead, 10 minutes free after" */
export function rulesSummary(r: Rules) {
  const [notify, days, before, after] = [r.minNoticeMinutes, r.windowDays, r.bufferBeforeMinutes, r.bufferAfterMinutes].map(number)
  const most = MOST_FIELDS.filter((f) => number(r[f.name])).map((f) => `${number(r[f.name])} ${f.after}`)
  return sentence([
    notify ? notice(notify) : 'no notice needed',
    days ? `up to ${count(days, 'day')} ahead` : '',
    before && after ? (before === after ? `${count(before, 'minute')} free before and after` : `${count(before, 'minute')} free before and ${after} after`)
      : before ? `${count(before, 'minute')} free before`
      : after ? `${count(after, 'minute')} free after` : '',
    most.length ? `at most ${list(most)}` : '',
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
export function guestsSummary({ places, others, accepts, listed = true, client = false, policy = false }: { /** They have a cancellation policy (D-161). */ policy?: boolean; /** One client's own link (D-138). */ client?: boolean; /** Blank unless it's a group event. */ places: string; others: boolean; /** Who has to say yes first, if anyone. */ accepts: string | null; /** Shown on their booking page (D-137). */ listed?: boolean }) {
  const [hidden, rule] = [listed ? '' : 'hidden from your booking page', policy ? 'with a cancellation policy' : '']
  if (places !== '') return sentence([`up to ${count(number(places), 'guest')} at a time`, rule, hidden])
  if (client) return sentence([others ? 'your client, who can bring others' : 'just your client', accepts ? `${accepts} each booking` : 'booked right away', rule])
  return sentence([others ? 'one guest, who can bring others' : 'one guest at a time', accepts ? `${accepts} each booking` : 'booked right away', rule, hidden])
}

/** "Our confirmation page, with 2 links" */
export function afterSummary({ own, url, links }: { own: boolean; url: string; links: readonly unknown[] }) {
  const page = webAddress(url)
  return own ? (page ? `Goes to ${siteOf(page)}` : 'Goes to your own page') : links.length ? `Our confirmation page, with ${count(links.length, 'link')}` : 'Our confirmation page'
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

/** "Name, email, 4 questions and a note". `known` when we have their name and email already (D-138). */
export function questionsSummary(questions: number, note: boolean, { known = false } = {}) {
  const asked = [...(known ? [] : ['name', 'email']), ...(questions ? [count(questions, 'question')] : []), ...(note ? ['a note'] : [])]
  return asked.length ? sentence([list(asked)]) : 'None'
}

/** "1 day and 1 hour before" */
export const remindersSummary = (minutes: number[]) => (minutes.length ? `${list([...minutes].sort((a, b) => b - a).map(reminderLabel))} before` : 'None')

/** "None", "1 hour after it's over", "3 emails" */
export const emailsSummary = (emails: Pick<AutoEmail, 'on' | 'minutes'>[]) => (!emails.length ? 'None' : emails.length === 1 ? whenLabel(emails[0]) : `${emails.length} emails`)
