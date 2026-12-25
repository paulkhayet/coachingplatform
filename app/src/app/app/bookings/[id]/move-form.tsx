'use client'

import { useActionState, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { TimeGrid } from '@/components/booking/time-grid'
import { timeZoneLabel } from '@/lib/time-zones'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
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
    <form action={formAction} className="grid gap-3">
      <button type="button" onClick={() => setChosen(null)} className="text-muted-foreground flex items-center gap-1 justify-self-start text-sm hover:underline"><ArrowLeft className="size-4" aria-hidden="true" /> Pick a different time</button>
      <div className="text-sm">
        <p>Move to <span className="font-medium">{at(tz)}</span> ({timeZoneLabel(tz)})?</p>
        {theirs && <p className="text-muted-foreground">{theirs} for {guestName}.</p>}
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="move-note">Message to {guestName} <span className="text-muted-foreground font-normal">(optional)</span></Label>
        <NoteField id="move-note" defaultValue={state.note} placeholder="Something came up. Does this time work?" />
      </div>
      {state.message && <Alert variant="destructive"><AlertDescription>{state.message}</AlertDescription></Alert>}
      <input type="hidden" name="start" value={chosen} />
      <Button type="submit" className="justify-self-start" disabled={pending}>{pending ? 'Moving…' : 'Move and email them'}</Button>
    </form>
  )
}
