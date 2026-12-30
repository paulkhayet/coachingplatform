'use client'

import { useActionState, useEffect, useState } from 'react'
import { Plus, X } from 'lucide-react'
import { Checkbox, Choice } from '@/components/ui/choice'
import { NativeSelect } from '@/components/ui/native-select'
import { Alert, AlertDescription, FormMessage } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { DateField } from '@/components/ui/date-field'
import { Hint, TextField } from '@/components/ui/field'
import { CalendarOptions } from '@/components/calendar-options'
import type { AccountCalendars } from '@/lib/calendars/names'
import { Label } from '@/components/ui/label'
import { SaveRow } from '@/components/ui/save-row'
import { TimeField } from '@/components/ui/time-field'
import { TimeZoneSelect } from '@/components/time-zone-select'
import { keepChoices } from '@/lib/forms'
import { cn } from '@/lib/utils'
import { MINUTES_PER_DAY, WEEKDAYS, formatClock, parseClock, weekdayOf } from '@/lib/slots'
import type { TimeRange, WeeklyWindow } from '@/db/schema'
import { MOST_FIELDS, type Most } from '@/lib/booking/limits'
import { addTimeOff, saveAvailability, saveBusinessOffer, saveDateHours, saveLimits, type AvailabilityState, type LimitsState } from './actions'

// Monday first, the way most people read a work week.
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0]

type Row = { start: string; end: string }
const toRow = (r: TimeRange): Row => ({ start: formatClock(r.start), end: r.end === MINUTES_PER_DAY ? '24:00' : formatClock(r.end) })
const fromRow = (r: Row): TimeRange => ({ start: parseClock(r.start) ?? -1, end: parseClock(r.end === '00:00' ? '24:00' : r.end) ?? -1 })

export function useDays(initial: WeeklyWindow[]) {
  const [days, setDays] = useState<Record<number, Row[]>>(() => {
    const out: Record<number, Row[]> = {}
    for (const w of initial) (out[w.day] ??= []).push(toRow(w))
    return out
  })
  // The hours of days they've unticked, so ticking one again brings its hours back.
  const [unticked, setUnticked] = useState<Record<number, Row[]>>({})
  const update = (day: number, rows: Row[]) => setDays((d) => ({ ...d, [day]: rows }))
  const toggle = (day: number, on: boolean) => {
    if (!on) setUnticked((u) => ({ ...u, [day]: days[day] ?? [] }))
    update(day, on ? unticked[day] ?? [{ start: '09:00', end: '17:00' }] : [])
  }
  const weekly: WeeklyWindow[] = DAY_ORDER.flatMap((day) =>
    (days[day] ?? []).map((r) => ({ day, ...fromRow(r) })),
  )
  return { days, update, toggle, weekly }
}

/** More hours for a day: an hour after the last ones, until 5 if there's time, so they don't overlap. */
function moreHours(rows: Row[]): Row {
  const last = Math.max(0, ...rows.map((r) => fromRow(r).end))
  if (!last || last > 22 * 60) return { start: '13:00', end: '17:00' }
  return toRow({ start: last + 60, end: Math.max(17 * 60, last + 120) })
}

/** One "from – until". Without `onRemove` it's the only one that day. */
function TimeRangeFields({ row, label, onChange, onRemove }: { row: Row; label: string; onChange: (row: Row) => void; onRemove?: () => void }) {
  return (
    <div className="flex items-center gap-1.5">
      <TimeField value={row.start} aria-label={`${label} start`} className="w-22 px-2 text-center @4xl:w-24" onChange={(start) => onChange({ ...row, start })} />
      <span className="text-muted-foreground text-sm" aria-hidden="true">–</span>
      <TimeField value={row.end} after={row.start} aria-label={`${label} end`} className="w-22 px-2 text-center @4xl:w-24" onChange={(end) => onChange({ ...row, end })} />
      {onRemove && <Button type="button" variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={`Remove ${label} hours`} onClick={onRemove}><X /></Button>}
    </div>
  )
}

/**
 * One line per weekday, with any number of times on it. Where it's narrow the times stack, and the button that
 * adds more moves under the day's name, so two fields and a button still fit on a small phone.
 */
export function DayRows({ days, update, toggle, offLabel = 'Unavailable', className }: { className?: string; days: Record<number, Row[]>; update: (day: number, rows: Row[]) => void; toggle: (day: number, on: boolean) => void; offLabel?: string }) {
  return (
    <div className={cn('@container divide-y', className)}>
      {DAY_ORDER.map((day) => {
        const rows = days[day] ?? []
        const several = rows.length > 1
        const add = (className?: string) => (
          <Button type="button" variant="ghost" size="icon-sm" className={cn('text-muted-foreground', className)} aria-label={`Add more hours on ${WEEKDAYS[day]}`} title="Add more hours" onClick={() => update(day, [...rows, moreHours(rows)])}><Plus /></Button>
        )
        return (
          <div key={day} className="flex items-start gap-2 py-2 first:pt-0 last:pb-0">
            <div className="w-14 shrink-0 @lg:w-26 @4xl:w-32">
              <label className="flex h-(--h-control) cursor-pointer items-center gap-2 text-sm font-medium">
                <Checkbox checked={rows.length > 0} aria-label={WEEKDAYS[day]} onChange={(e) => toggle(day, e.target.checked)} />
                <span aria-hidden="true"><span className="@lg:hidden">{WEEKDAYS[day].slice(0, 3)}</span><span className="hidden @lg:inline">{WEEKDAYS[day]}</span></span>
              </label>
              {several && add('mt-3 -ml-2 @lg:hidden')}
            </div>
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-2 @4xl:gap-x-4">
              {rows.map((r, i) => (
                <TimeRangeFields key={i} row={r} label={WEEKDAYS[day]} onChange={(next) => update(day, rows.map((x, j) => (j === i ? next : x)))} onRemove={several ? () => update(day, rows.filter((_, j) => j !== i)) : undefined} />
              ))}
              {rows.length === 0
                ? <span className="text-muted-foreground flex h-(--h-control) items-center text-sm">{offLabel}</span>
                : add(several ? '-ml-1 hidden @lg:inline-flex @4xl:-ml-3' : '-ml-2.5')}
            </div>
          </div>
        )
      })}
    </div>
  )
}

/** Save, with what happened next to it. */
export function WeeklyHoursForm({ initial, timezone }: { initial: WeeklyWindow[]; timezone: string }) {
  const [state, action, pending] = useActionState<AvailabilityState, FormData>(saveAvailability, {})
  const { days, update, toggle, weekly } = useDays(initial)
  return (
    <form action={action} onReset={keepChoices} className="grid grid-cols-1 gap-5">
      <input type="hidden" name="weekly" value={JSON.stringify(weekly)} />
      <DayRows days={days} update={update} toggle={toggle} />
      <div className="border-t pt-5">
        <div className="grid gap-1.5 sm:max-w-xs">
          <Label htmlFor="timezone">Your time zone</Label>
          <TimeZoneSelect defaultValue={timezone} />
          <Hint>Your hours stay the same when the clocks change.</Hint>
        </div>
      </div>
      <SaveRow state={state} pending={pending} label="Save hours" />
    </form>
  )
}

/** The most bookings you take in all (D-160). */
export function LimitsForm({ most }: { most: Most | null }) {
  const [state, action, pending] = useActionState<LimitsState, FormData>(saveLimits, {})
  return (
    <form action={action} onReset={keepChoices} className="grid grid-cols-1 gap-5" noValidate>
      <div className="grid items-start gap-4 sm:grid-cols-3">
        {MOST_FIELDS.map(({ name, max, after }) => (
          <TextField key={name} id={name} type="number" min={1} max={max} label={`Most ${after}`} placeholder="No limit" defaultValue={most?.[name] ?? ''} error={state.errors?.[name]} />
        ))}
      </div>
      <SaveRow state={state} pending={pending} label="Save limits" variant="outline" />
    </form>
  )
}

/** Your hours for one business (D-059): your default hours, or separate hours just for this business. */
export function BusinessOfferForm({ businessName, offered, personal, calendars, destination, openingNote }: { businessName: string; offered: WeeklyWindow[] | null; personal: WeeklyWindow[]; calendars: AccountCalendars[] | null; destination: string; openingNote?: string }) {
  const [state, action, pending] = useActionState<AvailabilityState, FormData>(saveBusinessOffer, {})
  const [mode, setMode] = useState<'all' | 'some'>(offered ? 'some' : 'all')
  const { days, update, toggle, weekly } = useDays(offered ?? personal)
  return (
    <form action={action} onReset={keepChoices} className="grid grid-cols-1 gap-5">
      <input type="hidden" name="weekly" value={JSON.stringify(weekly)} />
      <fieldset className="grid gap-2.5">
        <legend className="sr-only">Hours for {businessName}</legend>
        <Choice type="radio" name="mode" value="all" checked={mode === 'all'} onChange={() => setMode('all')}>Use my default hours</Choice>
        <Choice type="radio" name="mode" value="some" checked={mode === 'some'} onChange={() => setMode('some')}>Set different hours</Choice>
      </fieldset>
      {mode === 'some' && <DayRows days={days} update={update} toggle={toggle} offLabel="Not working" />}
      {openingNote && <Hint>{openingNote}</Hint>}
      {calendars ? (
        <div className="grid gap-1.5 sm:max-w-xs">
          <Label htmlFor="offer-destination">Add {businessName} bookings to</Label>
          <NativeSelect id="offer-destination" name="destination" defaultValue={destination}>
            <option value="">My default calendar</option>
            <CalendarOptions accounts={calendars} chosen={destination} />
          </NativeSelect>
        </div>
      ) : <input type="hidden" name="destination" value={destination} />}
      <SaveRow state={state} pending={pending} label="Save" variant="outline" />
    </form>
  )
}

/**
 * Hours for one date (D-089). It starts as one button, and choosing a date fills in what applies that day, so
 * adding an extra hour is quick.
 */
export function DateHoursForm({ timezone, weekly, saved, min }: { timezone: string; weekly: WeeklyWindow[]; saved: Record<string, TimeRange[]>; min: string }) {
  const [state, action, pending] = useActionState<AvailabilityState, FormData>(saveDateHours, {})
  const [date, setDate] = useState('')
  const [rows, setRows] = useState<Row[]>([])
  const day = weekdayOf(date)
  // Ready for the next one.
  useEffect(() => { if (state.ok) setDate('') }, [state])
  const pick = (next: string) => {
    setDate(next)
    const usual = saved[next] ?? weekly.filter((w) => w.day === weekdayOf(next))
    setRows(usual.length ? usual.map(toRow) : [{ start: '09:00', end: '12:00' }])
  }
  return (
    <form action={action} className="grid grid-cols-1 gap-4">
      <input type="hidden" name="timezone" value={timezone} />
      <input type="hidden" name="hours" value={JSON.stringify(rows.map(fromRow))} />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <DateField id="date" name="date" aria-label="Date" min={min} value={date} onChange={pick} placeholder="Choose a date" className="w-52" />
        {/* "Saved" goes away once that date is removed again. */}
        {state.ok && !date && (!state.date || saved[state.date]) && <FormMessage state={state} />}
      </div>
      {day !== null && (
        <>
          <div className="grid justify-items-start gap-2">
            {rows.map((r, i) => <TimeRangeFields key={i} row={r} label={WEEKDAYS[day]} onChange={(next) => setRows(rows.map((x, j) => (j === i ? next : x)))} onRemove={rows.length > 1 ? () => setRows(rows.filter((_, j) => j !== i)) : undefined} />)}
            <Button type="button" variant="ghost" size="sm" className="text-primary -ml-2.5" onClick={() => setRows([...rows, moreHours(rows)])}><Plus /> Add more hours</Button>
          </div>
          {state.message && !state.ok && <Alert variant="destructive"><AlertDescription>{state.message}</AlertDescription></Alert>}
          <div className="flex gap-2">
            <Button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save this date'}</Button>
            <Button type="button" variant="ghost" onClick={() => setDate('')}>Cancel</Button>
          </div>
        </>
      )}
    </form>
  )
}

type When = { date: string; time: string }

/** A date and a time, sent together. */
function WhenField({ id, value, onChange, min, end = false }: { id: string; value: When; onChange: (value: When) => void; min?: string; end?: boolean }) {
  return (
    <div className="flex gap-2">
      <input type="hidden" name={id} value={value.date && `${value.date}T${value.time}`} />
      <DateField id={id} value={value.date} min={min} onChange={(date) => onChange({ ...value, date })} className="flex-1" />
      <TimeField value={value.time} aria-label={end ? 'Until, time' : 'From, time'} className="w-26 shrink-0" onChange={(time) => onChange({ ...value, time })} />
    </div>
  )
}

/** One button until it's needed. */
export function TimeOffForm({ timezone }: { timezone: string }) {
  const [state, action, pending] = useActionState<AvailabilityState, FormData>(addTimeOff, {})
  const [open, setOpen] = useState(false)
  const [start, setStart] = useState<When>({ date: '', time: '09:00' })
  const [end, setEnd] = useState<When>({ date: '', time: '17:00' })
  const [note, setNote] = useState('')
  if (!open) return <Button type="button" variant="outline" className="justify-self-start" onClick={() => setOpen(true)}><Plus /> Add time off</Button>
  return (
    <form action={action} className="grid grid-cols-1 gap-4">
      <input type="hidden" name="timezone" value={timezone} />
      <div className="grid gap-1.5">
        <Label htmlFor="start">From</Label>
        {/* Most time off is one day, so the end starts there too. */}
        <WhenField id="start" value={start} onChange={(next) => { setStart(next); if (!end.date || end.date < next.date) setEnd({ ...end, date: next.date }) }} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="end">Until</Label>
        <WhenField id="end" value={end} onChange={setEnd} min={start.date} end />
      </div>
      <TextField id="note" label="Note" optional value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="Vacation" hint="Only you see it." />
      {state.message && !state.ok && <Alert variant="destructive"><AlertDescription>{state.message}</AlertDescription></Alert>}
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>{pending ? 'Adding…' : 'Add time off'}</Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </form>
  )
}
