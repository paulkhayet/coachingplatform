import { calendarChoice, type AccountCalendars } from '@/lib/calendars/names'

/** The calendars bookings can go on, under each account's address when there's more than one. `chosen` stays choosable when its account can't be loaded just now. */
export function CalendarOptions({ accounts, chosen }: { accounts: AccountCalendars[]; chosen: string }) {
  const options = (a: AccountCalendars) => (a.calendars ?? []).filter((c) => c.owned).map((c) => <option key={c.id} value={calendarChoice(a.id, c.id)}>{c.name}{c.primary ? ' (main)' : ''}</option>)
  const listed = accounts.some((a) => a.calendars?.some((c) => c.owned && calendarChoice(a.id, c.id) === chosen))
  return (
    <>
      {accounts.length === 1 ? options(accounts[0]) : accounts.map((a) => <optgroup key={a.id} label={a.email}>{options(a)}</optgroup>)}
      {chosen && !listed && <option value={chosen}>The one chosen now</option>}
    </>
  )
}
