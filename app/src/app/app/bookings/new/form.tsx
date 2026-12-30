'use client'

import { useActionState, useEffect, useMemo, useState } from 'react'
import { ChosenTime } from '@/components/booking/chosen-time'
import { TimeGrid } from '@/components/booking/time-grid'
import { timeZoneLabel } from '@/lib/time-zones'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Choice } from '@/components/ui/choice'
import { TextField } from '@/components/ui/field'
import { MAX_LOOKAHEAD_DAYS } from '@/lib/booking/when'
import { cn } from '@/lib/utils'
import { localDay } from '@/lib/zoned-time'
import type { AddBookingState, OtherTimes } from './actions'

/** Where someone clicked on their calendar (D-127): a day, and in the week view a half hour in it. */
export interface Spot {
  /** "2026-12-25" */
  day: string
  start?: string
}

export const SPOT_MINUTES = 30

/** The host picks a free time, then says who it's for (D-106). Times are in the zone the booking page uses. */
export function AddBookingForm({ starts, others, calendarUnavailable = false, tz, askPhone, guest, price, spot, action, onBooked, onTaken }: {
  starts: string[]
  others: OtherTimes
  calendarUnavailable?: boolean
  tz: string
  askPhone: boolean
  /** Who it's for, when that's known already (D-169). It can still be changed. */
  guest?: { name: string; email: string; phone: string | null }
  /** What guests usually pay. */
  price?: string
  /** Starts from here instead of the first free day. */
  spot?: Spot
  action: (prev: AddBookingState, formData: FormData) => Promise<AddBookingState>
  onBooked?: (booked: NonNullable<AddBookingState['booked']>) => void
  onTaken?: () => void
}) {
  const [state, formAction, pending] = useActionState<AddBookingState, FormData>(action, {})
  // Undefined until they touch it, and null while they're choosing another.
  const [picked, setPicked] = useState<string | null | undefined>(undefined)
  const wanted = picked ?? spot?.start
  // A usual time first, and then one outside the usual hours (D-163), which clicking there asks for.
  const outside = useMemo(() => new Set(typeof others === 'string' ? [] : others), [others])
  const [showOutside, setShowOutside] = useState(false)
  // Free times can start on the quarter hour, so anything in the half hour they clicked will do.
  const found = picked === null || !wanted ? undefined
    : [...starts, ...outside].find((s) => (picked ? s === picked : s >= wanted && Date.parse(s) < Date.parse(wanted) + SPOT_MINUTES * 60_000))
  const chosen = found ?? null
  const shown = useMemo(() => (showOutside ? [...starts, ...outside].sort() : starts), [showOutside, starts, outside])
  const [day, setDay] = useState(spot?.day)
  // An answer about one time says nothing about the next one they choose.
  const [dealtWith, setDealtWith] = useState<AddBookingState | null>(null)

  useEffect(() => {
    if (state.booked) onBooked?.(state.booked)
    if (state.taken) onTaken?.()
    // Only when there's a new answer.
  }, [state])
  const toGuest = () => requestAnimationFrame(() => document.getElementById('guest-name')?.focus())
  // They've already said when, so the next thing is who.
  useEffect(() => {
    if (spot && chosen) toGuest()
    // Only as it opens.
  }, [])

  const { errors, values } = state
  const wrong = dealtWith === state ? undefined : state.message ?? errors?.start
  const moment = (iso: string) => new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(iso))
  const dayName = (key: string) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric' }).format(new Date(key))
  const tooFar = (iso: string) => Date.parse(iso) > Date.now() + MAX_LOOKAHEAD_DAYS * 86_400_000
  const missed = chosen || picked === null || wrong ? null
    : wanted ? (tooFar(wanted) ? `You can book up to ${MAX_LOOKAHEAD_DAYS} days ahead, so ${moment(wanted)} is too far off.` : `${moment(wanted)} isn’t ${typeof others === 'string' ? 'open for this. It’s outside the available hours, taken or too short' : 'free. Something else is on then, or it’s too short'}.`)
    : spot && !shown.some((s) => localDay(new Date(s), tz) === spot.day) ? (tooFar(spot.day) ? `You can book up to ${MAX_LOOKAHEAD_DAYS} days ahead, so ${dayName(spot.day)} is too far off.` : `Nothing is free ${outside.size && !showOutside ? 'in the usual hours ' : ''}on ${dayName(spot.day)}.`)
    : null

  return (
    <form action={formAction} className="grid grid-cols-1 gap-4">
      {missed && shown.length > 0 && <Alert variant="info"><AlertDescription>{missed} Choose another time.</AlertDescription></Alert>}
      {!chosen && wrong && <Alert variant="destructive"><AlertDescription>{wrong}</AlertDescription></Alert>}
      {!chosen && outside.size > 0 && <Choice checked={showOutside} onChange={(ev) => { const { checked } = ev.target; setShowOutside(checked) }} hint="Whenever nothing else is on, like a booking, time off or something in Google Calendar.">Show times outside the usual hours</Choice>}
      {chosen
        ? <ChosenTime title={moment(chosen)} onChange={() => { setDay(localDay(new Date(chosen), tz)); setPicked(null); setShowOutside(outside.has(chosen)) }}>{timeZoneLabel(tz)}{outside.has(chosen) && <span className="block">Outside the usual hours</span>}</ChosenTime>
        : shown.length > 0 ? <div data-picking><TimeGrid key={String(showOutside)} starts={shown} outside={showOutside ? outside : undefined} tz={tz} from={day} onDay={setDay} onPick={(s) => { setPicked(s); setDealtWith(state); toGuest() }} /></div>
        : <p className="text-sm">{calendarUnavailable ? 'Google Calendar can’t be checked right now, so we can’t show times. Please try again in a few minutes.' : `There are no free times${outside.size ? ' in the usual hours' : ''} in the next ${MAX_LOOKAHEAD_DAYS} days.`}</p>}
      {!chosen && typeof others === 'string' && <p className="text-muted-foreground text-sm">With {others}, you can also book outside the usual hours.</p>}
      {/* Kept while they choose another time, with what they've typed. */}
      <div className={cn('grid grid-cols-1 gap-4', !chosen && 'hidden')}>
        <TextField id="guest-name" name="name" required autoComplete="off" label="Guest’s name" maxLength={120} defaultValue={values?.name ?? guest?.name} error={errors?.name} />
        <TextField id="guest-email" name="email" required autoComplete="off" type="email" label="Guest’s email" defaultValue={values?.email ?? guest?.email} error={errors?.email} />
        {askPhone && <TextField id="guest-phone" name="phone" required autoComplete="off" type="tel" label="Guest’s phone number" maxLength={40} defaultValue={values?.phone ?? guest?.phone ?? undefined} error={errors?.phone} />}
        {chosen && wrong && <Alert variant="destructive"><AlertDescription>{wrong}</AlertDescription></Alert>}
        <input type="hidden" name="start" value={chosen ?? ''} />
        {chosen && outside.has(chosen) && <input type="hidden" name="anyHours" value="1" />}
        <Button type="submit" className="justify-self-start" disabled={pending}>{pending ? 'Booking…' : 'Book and email them'}</Button>
      </div>
      {price && <p className="text-muted-foreground text-sm">Guests usually pay {price} for this. A booking you add is free, so collect the money yourself if you want it.</p>}
    </form>
  )
}
