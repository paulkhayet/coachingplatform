import type { CalendarProvider } from '@/db/schema'

/** What each kind of calendar is called in the app. */
export const PROVIDER_NAMES: Record<CalendarProvider, string> = { google: 'Google Calendar', microsoft: 'Outlook' }

/** Of someone's connected calendars, what to call them together: "Google Calendar", or "your calendars" for more than one kind or account. */
export const calendarsName = (accounts: { provider: CalendarProvider }[]) => (accounts.length === 1 ? PROVIDER_NAMES[accounts[0].provider] : 'your calendars')

/** An account's calendars, as the forms show them. `null` when we couldn't load them just now. */
export interface AccountCalendars { id: string; email: string; provider: CalendarProvider; calendars: { id: string; name: string; primary: boolean; owned: boolean }[] | null }

/** One calendar on one account, as a form's value. */
export const calendarChoice = (accountId: string, calendarId: string) => `${accountId} ${calendarId}`
export function readChoice(value: string): { accountId: string; calendarId: string } | null {
  const at = value.indexOf(' ')
  return at > 0 && at < value.length - 1 ? { accountId: value.slice(0, at), calendarId: value.slice(at + 1) } : null
}

/** What a saved calendar problem is about, for a short label: "We couldn’t add this booking to Outlook. We’ll keep trying." */
export const calendarIn = (problem: string) => Object.values(PROVIDER_NAMES).find((name) => problem.includes(name)) ?? 'Calendar'
