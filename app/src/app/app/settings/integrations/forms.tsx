'use client'

import { useActionState, useState, useTransition } from 'react'
import { LoaderCircle } from 'lucide-react'
import { CalendarOptions } from '@/components/calendar-options'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Choice } from '@/components/ui/choice'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { NativeSelect } from '@/components/ui/native-select'
import { Label } from '@/components/ui/label'
import { SaveRow } from '@/components/ui/save-row'
import { PROVIDER_NAMES, calendarChoice, readChoice, type AccountCalendars } from '@/lib/calendars/names'
import { keepChoices } from '@/lib/forms'
import { disconnectCalendar, saveCalendars, type IntegrationState } from './actions'

/** An account that's connected. `calendars` is null when it needs reconnecting, or couldn't be loaded just now. */
export interface AccountRow extends AccountCalendars { busy: string[]; problem?: string | null }

/** Which calendars to check, on every account, and the one that bookings go to. */
export function CalendarChoicesForm({ accounts, destination, personal = false }: { personal?: boolean; accounts: AccountRow[]; destination: string }) {
  const [state, action, pending] = useActionState<IntegrationState, FormData>(saveCalendars, {})
  const several = accounts.length > 1
  const boxes = (a: AccountRow) => a.calendars?.map((c) => (
    <Choice key={c.id} name="busy" value={calendarChoice(a.id, c.id)} defaultChecked={a.busy.includes(c.id)}>{c.name}{c.primary && <span className="text-muted-foreground text-xs"> (main)</span>}</Choice>
  ))
  return (
    <form action={action} onReset={keepChoices} className="grid grid-cols-1 gap-5">
      {accounts.map((a) => a.calendars && <input key={a.id} type="hidden" name="shown" value={a.id} />)}
      {several ? (
        <div className="divide-y rounded-lg border">
          {accounts.map((a) => (
            <fieldset key={a.id} className="grid min-w-0 gap-2 p-4">
              <legend className="sr-only">{a.email}</legend>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0"><p className="text-sm font-medium break-words">{a.email}</p><p className="text-muted-foreground text-xs">{PROVIDER_NAMES[a.provider]}</p></div>
                <DisconnectAccount id={a.id} email={a.email} provider={a.provider} usual={readChoice(destination)?.accountId === a.id} />
              </div>
              {a.problem !== undefined ? (
                <Alert variant="warning"><AlertDescription>
                  <p>{a.problem ?? 'It needs to be reconnected.'}{a.busy.length > 0 && ' Until then, nobody can book you, because we can’t see when you’re busy.'}</p>
                  <a href={`/api/${a.provider}/connect?again=${a.id}`} className="text-primary font-medium hover:underline">Reconnect it</a>
                </AlertDescription></Alert>
              ) : a.calendars ? boxes(a) : <p className="text-muted-foreground text-sm">We couldn’t load its calendars just now. Refresh to try again.</p>}
            </fieldset>
          ))}
          <p className="text-muted-foreground px-4 py-3 text-xs">You’re busy when any ticked calendar says so{personal ? '' : ', for all your businesses'}.</p>
        </div>
      ) : (
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium">Check these calendars for conflicts{personal ? '' : ' (for all your businesses)'}</legend>
          {accounts.map(boxes)}
        </fieldset>
      )}
      <div className="grid gap-1.5 sm:max-w-sm">
        <Label htmlFor="destination">Add bookings to (default)</Label>
        <NativeSelect id="destination" name="destination" defaultValue={destination}>
          <CalendarOptions accounts={accounts} chosen={destination} />
        </NativeSelect>
      </div>
      <SaveRow state={state} pending={pending} label="Save calendar settings" />
    </form>
  )
}

/** Asks first when there are several, because it's easy to take the wrong one. */
export function DisconnectAccount({ id, email, provider, last = false, usual = false }: { id: string; email: string; provider: AccountRow['provider']; last?: boolean; usual?: boolean }) {
  const [open, setOpen] = useState(false)
  const [pending, start] = useTransition()
  const go = () => start(() => disconnectCalendar(id))
  if (last) return <Button type="button" variant="ghost" size="sm" className="text-muted-foreground -ml-3" disabled={pending} onClick={go}>Disconnect {PROVIDER_NAMES[provider]}</Button>
  return (
    <>
      <Button type="button" variant="ghost" size="sm" className="text-muted-foreground -my-1 -mr-2" aria-label={`Disconnect ${email}`} onClick={() => setOpen(true)}>Disconnect</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <div className="grid gap-1.5">
            <DialogTitle>Disconnect {email}?</DialogTitle>
            <DialogDescription>Its busy times won’t block bookings any more. Bookings already on it stay there{usual && ', and new ones go to another of your calendars'}.</DialogDescription>
          </div>
          <div className="flex justify-end gap-2">
            <DialogClose asChild><Button type="button" variant="outline" disabled={pending}>Keep it</Button></DialogClose>
            <Button type="button" variant="destructive" disabled={pending} onClick={go}>{pending && <LoaderCircle className="animate-spin" aria-hidden="true" />} Disconnect</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
