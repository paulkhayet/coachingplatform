'use client'

import { useActionState, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { TimeGrid } from '@/components/booking/time-grid'
import { timeZoneLabel } from '@/lib/time-zones'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { TextField } from '@/components/ui/field'
import type { AddBookingState } from './actions'

/** The host picks a free time, then says who it's for (D-106). Times are in the zone the booking page uses. */
export function AddBookingForm({ starts, tz, askPhone, action }: { starts: string[]; tz: string; askPhone: boolean; action: (prev: AddBookingState, formData: FormData) => Promise<AddBookingState> }) {
  const [state, formAction, pending] = useActionState<AddBookingState, FormData>(action, {})
  const [chosen, setChosen] = useState<string | null>(null)
  if (!chosen) return <TimeGrid starts={starts} tz={tz} onPick={setChosen} />
  const at = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(chosen))
  const { errors, values } = state
  return (
    <form action={formAction} className="grid gap-4">
      <button type="button" onClick={() => setChosen(null)} className="text-muted-foreground flex items-center gap-1 justify-self-start text-sm hover:underline"><ArrowLeft className="size-4" aria-hidden="true" /> Pick a different time</button>
      <p className="text-sm"><span className="font-medium">{at}</span> ({timeZoneLabel(tz)})</p>
      <TextField id="guest-name" name="name" required autoComplete="off" label="Guest’s name" maxLength={120} defaultValue={values?.name} error={errors?.name} />
      <TextField id="guest-email" name="email" required autoComplete="off" type="email" label="Guest’s email" defaultValue={values?.email} error={errors?.email} />
      {askPhone && <TextField id="guest-phone" name="phone" required autoComplete="off" type="tel" label="Guest’s phone number" maxLength={40} defaultValue={values?.phone} error={errors?.phone} />}
      {(state.message || errors?.start) && <Alert variant="destructive"><AlertDescription>{state.message ?? errors?.start}</AlertDescription></Alert>}
      <input type="hidden" name="start" value={chosen} />
      <Button type="submit" className="justify-self-start" disabled={pending}>{pending ? 'Booking…' : 'Book and email them'}</Button>
    </form>
  )
}
