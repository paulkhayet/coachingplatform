'use client'

import { useActionState, useState } from 'react'
import { ChosenTime } from '@/components/booking/chosen-time'
import { TimeGrid } from '@/components/booking/time-grid'
import { timeZoneLabel } from '@/lib/time-zones'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Optional } from '@/components/ui/field'
import { Label } from '@/components/ui/label'
import type { HostChangeState } from '../actions'
import { NoteField } from '@/components/booking/note-field'

/** The host picks another free time and can say why (D-088). Times are in the zone the booking page uses. */
export function MoveForm({ starts, tz, guestName, guestZone, action }: { starts: string[]; tz: string; guestName: string; guestZone: string | null; action: (prev: HostChangeState, formData: FormData) => Promise<HostChangeState> }) {
  const [state, formAction, pending] = useActionState<HostChangeState, FormData>(action, {})
  const [chosen, setChosen] = useState<string | null>(null)
  if (!chosen) return <TimeGrid starts={starts} tz={tz} onPick={setChosen} />
  const at = (timeZone: string) => new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(chosen))
  const theirs = guestZone && at(guestZone) !== at(tz) ? at(guestZone) : null
  return (
    <form action={formAction} className="grid grid-cols-1 gap-4">
      <ChosenTime title={at(tz)} onChange={() => setChosen(null)}>{timeZoneLabel(tz)}{theirs && <span className="block">{theirs} for {guestName}</span>}</ChosenTime>
      <div className="grid gap-1.5">
        <Label htmlFor="move-note">Message to {guestName} <Optional /></Label>
        <NoteField id="move-note" defaultValue={state.note} placeholder="Something came up. Does this time work?" />
      </div>
      {state.message && <Alert variant="destructive"><AlertDescription>{state.message}</AlertDescription></Alert>}
      <input type="hidden" name="start" value={chosen} />
      <Button type="submit" className="justify-self-start" disabled={pending}>{pending ? 'Moving…' : 'Move and email them'}</Button>
    </form>
  )
}
