import { CalendarDays } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { calendarsOn, openTo } from '@/lib/calendars'
import { MAX_ACCOUNTS, lookupAccounts } from '@/lib/calendars/accounts'
import { calendarChoice } from '@/lib/calendars/names'
import { Connection, Facts } from './connection'
import { CalendarChoicesForm, DisconnectAccount, type AccountRow } from './forms'

const outcomes: Record<string, { ok: boolean; text: string }> = {
  connected: { ok: true, text: 'Google Calendar connected. Your busy times now block bookings.' },
  connected_meet: { ok: true, text: 'Google Calendar connected. Your busy times now block bookings, and each 30-minute meeting gets its own Google Meet link.' },
  disconnected: { ok: true, text: 'Calendar disconnected, and schedulefa.st’s access was removed.' },
  full: { ok: false, text: `You can connect up to ${MAX_ACCOUNTS} calendar accounts. Disconnect one you don’t use first.` },
  denied: { ok: false, text: 'Google Calendar wasn’t connected because access wasn’t allowed.' },
  missing_scopes: { ok: false, text: 'Please tick all three calendar permissions on Google’s screen. Without them we can’t check conflicts or add bookings.' },
  expired: { ok: false, text: 'That connection attempt expired. Try again.' },
  error: { ok: false, text: 'We couldn’t connect Google Calendar. Try again in a moment.' },
  not_available: { ok: false, text: 'Connecting Google Calendar isn’t available for your account yet.' },
  not_configured: { ok: false, text: 'Google Calendar isn’t set up on this server yet.' },
}

/** The calendars someone has connected: one looks as simple as it is, and more are listed together (D-177). */
export async function CalendarCard({ userId, email, outcome, personal = false }: { userId: string; email: string; outcome?: string; personal?: boolean }) {
  const message = outcome && Object.hasOwn(outcomes, outcome) ? outcomes[outcome] : undefined
  const open = openTo(email)
  const { accounts, failed } = open.length ? await lookupAccounts(userId) : { accounts: [], failed: false }
  const several = accounts.length > 1
  const name = several ? 'Calendars' : 'Google Calendar'
  const description = `Keep bookings off your busy times, and add each booking to your calendar.${personal ? '' : several ? ' They work for every business you’re in.' : ' One connection works for every business you’re in.'}`
  if (failed) {
    return (
      <Connection icon={CalendarDays} name={name} description={description}>
        <Alert variant="warning"><AlertDescription>We couldn’t check your Google Calendar connection just now. Refresh to try again.</AlertDescription></Alert>
      </Connection>
    )
  }
  const loaded = new Map((await calendarsOn(accounts)).map((a) => [a.id, a.calendars]))
  // "primary" is Google's alias for someone's main calendar; show it as that calendar.
  const real = (accountId: string, id: string) => (id === 'primary' ? (loaded.get(accountId)?.find((c) => c.primary)?.id ?? id) : id)
  const rows: AccountRow[] = accounts.map((a) => ({
    id: a.id, email: a.email, provider: a.provider, calendars: loaded.get(a.id) ?? null, busy: a.busyCalendarIds.map((id) => real(a.id, id)),
    ...(a.status !== 'active' ? { problem: a.lastError } : {}),
  }))
  const usual = accounts.find((a) => a.destinationCalendarId)
  const main = rows[0]?.calendars?.find((c) => c.primary)
  const destination = usual ? calendarChoice(usual.id, real(usual.id, usual.destinationCalendarId!)) : main ? calendarChoice(rows[0].id, main.id) : ''
  const broken = accounts.filter((a) => a.status !== 'active').length
  const [only] = accounts
  const another = accounts.length > 0 && accounts.length < MAX_ACCOUNTS && <Button asChild variant="outline" size="sm"><a href="/api/google/connect?another">Connect another Google account</a></Button>

  return (
    <Connection icon={CalendarDays} name={name} description={description}
      status={!accounts.length ? null : broken ? { tone: 'warning', text: several ? `${broken} ${broken === 1 ? 'needs' : 'need'} reconnecting` : 'Needs reconnecting' } : { tone: 'success', text: several ? `${accounts.length} connected` : 'Connected' }}>
        {message && <Alert variant={message.ok ? 'success' : 'destructive'}><AlertDescription>{message.text}</AlertDescription></Alert>}

        {!open.length ? (
          <p className="text-muted-foreground text-sm">Connecting Google Calendar is coming soon. Until then, add time off for anything that should block bookings.</p>
        ) : !only ? (
          <>
            <Facts>{[
              'We check when you’re busy, without seeing what your events are.',
              'We add bookings to a calendar you choose, and only ever change events we created.',
              'Bookings can get their own Google Meet link.',
              'You can disconnect at any time, here or in your Google account.',
            ]}</Facts>
            <Button asChild className="justify-self-start"><a href="/api/google/connect">Connect Google Calendar</a></Button>
          </>
        ) : several ? (
          <>
            <CalendarChoicesForm key={rows.map((r) => r.id).join()} personal={personal} accounts={rows} destination={destination} />
            {another && <div className="border-t pt-4">{another}</div>}
          </>
        ) : only.status !== 'active' ? (
          <>
            <Alert variant="warning"><AlertDescription>{only.lastError ?? 'Google Calendar needs to be reconnected.'} Until then, bookings can’t see your busy times.</AlertDescription></Alert>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <Button asChild><a href={`/api/google/connect?again=${only.id}`}>Reconnect Google Calendar</a></Button>
              <DisconnectAccount id={only.id} email={only.email} provider={only.provider} last />
            </div>
          </>
        ) : (
          <>
            <p className="text-sm">Connected as <span className="font-medium">{only.email}</span></p>
            {rows[0].calendars ? (
              <CalendarChoicesForm personal={personal} accounts={rows} destination={destination} />
            ) : (
              <Alert variant="warning"><AlertDescription>We couldn’t load your calendars from Google just now. Refresh to try again.</AlertDescription></Alert>
            )}
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t pt-4">
              {another}
              <DisconnectAccount id={only.id} email={only.email} provider={only.provider} last />
            </div>
          </>
        )}
    </Connection>
  )
}
