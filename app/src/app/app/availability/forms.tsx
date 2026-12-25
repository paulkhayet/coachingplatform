'use client'

import { useActionState, useEffect, useState } from 'react'
import { Plus, X } from 'lucide-react'
import { Checkbox, Choice } from '@/components/ui/choice'
import { NativeSelect } from '@/components/ui/native-select'
import { Alert, AlertDescription, FormMessage } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { DateField } from '@/components/ui/date-field'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { TimeField } from '@/components/ui/time-field'
import { TimeZoneSelect } from '@/components/time-zone-select'
import { cn } from '@/lib/utils'
import { MINUTES_PER_DAY, WEEKDAYS, formatClock, parseClock, weekdayOf } from '@/lib/slots'
import type { TimeRange, WeeklyWindow } from '@/db/schema'
import { addTimeOff, saveAvailability, saveBusinessOffer, saveDateHours, type AvailabilityState } from './actions'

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
  const update = (day: number, rows: Row[]) => setDays((d) => ({ ...d, [day]: rows }))
  const weekly: WeeklyWindow[] = DAY_ORDER.flatMap((day) =>
    (days[day] ?? []).map((r) => ({ day, ...fromRow(r) })),
  )
  return { days, update, weekly }
}

/** From and until, as many times as needed, for one day. */
function TimeRanges({ rows, label, onChange }: { rows: Row[]; label: string; onChange: (rows: Row[]) => void }) {
  const change = (i: number, part: Partial<Row>) => onChange(rows.map((x, j) => (j === i ? { ...x, ...part } : x)))
  return (
    <>
      {rows.map((r, i) => (
        <div key={i} className="flex min-w-0 items-center gap-2">
          <TimeField value={r.start} aria-label={`${label} start`} className="w-26" onChange={(start) => change(i, { start })} />
          <span className="text-muted-foreground text-sm">to</span>
          <TimeField value={r.end} after={r.start} aria-label={`${label} end`} className="w-26" onChange={(end) => change(i, { end })} />
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Remove these hours" onClick={() => onChange(rows.filter((_, j) => j !== i))}><X /></Button>
        </div>
      ))}
      <Button type="button" variant="ghost" size="sm" className="justify-self-start" onClick={() => onChange([...rows, { start: '13:00', end: '17:00' }])}>
        <Plus /> Add hours
      </Button>
    </>
  )
}

/** One row per weekday with any number of time ranges. */
export function DayRows({ days, update, offLabel = 'Unavailable', className }: { className?: string; days: Record<number, Row[]>; update: (day: number, rows: Row[]) => void; offLabel?: string }) {
  return (
    <div className={cn('divide-y rounded-lg border', className)}>
      {DAY_ORDER.map((day) => {
        const rows = days[day] ?? []
        const on = rows.length > 0
        return (
          <div key={day} className="flex flex-wrap items-start gap-x-4 gap-y-2 px-4 py-3">
            <label className="flex w-32 shrink-0 items-center gap-2 pt-1.5 text-sm font-medium">
              <Checkbox checked={on} onChange={(e) => update(day, e.target.checked ? [{ start: '09:00', end: '17:00' }] : [])} />
              {WEEKDAYS[day]}
            </label>
            <div className="grid min-w-0 flex-1 gap-2 max-sm:basis-full">
              {on ? <TimeRanges rows={rows} label={WEEKDAYS[day]} onChange={(next) => update(day, next)} /> : <span className="text-muted-foreground pt-1.5 text-sm">{offLabel}</span>}
            </div>
          </div>
        )
      })}
    </div>
  )
}

export function WeeklyHoursForm({ initial, timezone, saved }: { initial: WeeklyWindow[]; timezone: string; saved: boolean }) {
  const [state, action, pending] = useActionState<AvailabilityState, FormData>(saveAvailability, {})
  const { days, update, weekly } = useDays(initial)
  return (
    <form action={action} className="grid gap-5">
      <input type="hidden" name="weekly" value={JSON.stringify(weekly)} />
      {state.message && (
        <Alert variant={state.ok ? 'success' : 'destructive'}><AlertDescription>{state.message}</AlertDescription></Alert>
      )}
      {!saved && !state.ok && (
        <Alert variant="info"><AlertDescription>You’re using the default hours, weekdays 9 to 5, so people can already book you. Change them below and save if they don’t suit you.</AlertDescription></Alert>
      )}
      <div className="grid gap-1.5 sm:max-w-xs">
        <Label htmlFor="timezone">Your time zone</Label>
        <TimeZoneSelect defaultValue={timezone} />
      </div>
      <DayRows days={days} update={update} />
      <Button type="submit" className="justify-self-start" disabled={pending}>{pending ? 'Saving…' : 'Save hours'}</Button>
    </form>
  )
}

/** Your hours for one business (D-059): your default hours, or separate hours just for this business. */
export function BusinessOfferForm({ businessName, offered, personal, calendars, destination, openingNote }: { businessName: string; offered: WeeklyWindow[] | null; personal: WeeklyWindow[]; calendars: { id: string; name: string; primary: boolean; owned: boolean }[] | null; destination: string; openingNote: string }) {
  const [state, action, pending] = useActionState<AvailabilityState, FormData>(saveBusinessOffer, {})
  const [mode, setMode] = useState<'all' | 'some'>(offered ? 'some' : 'all')
  const { days, update, weekly } = useDays(offered ?? personal)
  return (
    <form action={action} className="grid gap-5">
      <input type="hidden" name="weekly" value={JSON.stringify(weekly)} />
      <FormMessage state={state} />
      <fieldset className="grid gap-2 text-sm">
        <Choice type="radio" name="mode" value="all" checked={mode === 'all'} onChange={() => setMode('all')}>Use my default hours for {businessName}</Choice>
        <Choice type="radio" name="mode" value="some" checked={mode === 'some'} onChange={() => setMode('some')}>Set different hours just for {businessName}</Choice>
      </fieldset>
      {mode === 'some' && <DayRows days={days} update={update} offLabel={`Not working for ${businessName}`} />}
      <p className="text-muted-foreground text-xs">{openingNote}</p>
      {calendars && (
        <div className="grid gap-1.5 sm:max-w-sm">
          <Label htmlFor="offer-destination">Add {businessName} bookings to</Label>
          <NativeSelect id="offer-destination" name="destination" defaultValue={destination}>
            <option value="">My default calendar</option>
            {calendars.filter((c) => c.owned).map((c) => <option key={c.id} value={c.id}>{c.name}{c.primary ? ' (main)' : ''}</option>)}
          </NativeSelect>
        </div>
      )}
      <Button type="submit" variant="outline" className="justify-self-start" disabled={pending}>{pending ? 'Saving…' : 'Save'}</Button>
    </form>
  )
}

/** Hours for one date (D-089). Picking a date starts from what applies that day, so adding an extra hour is quick. */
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
    <form action={action} className="grid gap-3">
      <input type="hidden" name="timezone" value={timezone} />
      <input type="hidden" name="hours" value={JSON.stringify(rows.map(fromRow))} />
      {/* "Saved" goes away once that date is removed again. */}
      {state.message && (!state.date || saved[state.date]) && <Alert variant={state.ok ? 'success' : 'destructive'}><AlertDescription>{state.message}</AlertDescription></Alert>}
      <div className="grid gap-1.5 justify-self-start">
        <Label htmlFor="date">Date</Label>
        <DateField id="date" name="date" min={min} value={date} onChange={pick} className="w-52" />
      </div>
      {day !== null && (
        <div className="grid gap-2">
          <p className="text-muted-foreground text-sm">Hours on this {WEEKDAYS[day]}</p>
          <TimeRanges rows={rows} label={WEEKDAYS[day]} onChange={setRows} />
        </div>
      )}
      <Button type="submit" variant="outline" className="justify-self-start" disabled={pending || day === null}>{pending ? 'Saving…' : 'Save for this date'}</Button>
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

export function TimeOffForm({ timezone }: { timezone: string }) {
  const [state, action, pending] = useActionState<AvailabilityState, FormData>(addTimeOff, {})
  const [start, setStart] = useState<When>({ date: '', time: '09:00' })
  const [end, setEnd] = useState<When>({ date: '', time: '17:00' })
  return (
    <form action={action} className="grid gap-3">
      <input type="hidden" name="timezone" value={timezone} />
      <FormMessage state={state} />
      <div className="grid gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="start">From</Label>
          <WhenField id="start" value={start} onChange={setStart} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="end">Until</Label>
          <WhenField id="end" value={end} onChange={setEnd} min={start.date} end />
        </div>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="note">Note <span className="text-muted-foreground font-normal">(optional, only you see it)</span></Label>
        <Input id="note" name="note" maxLength={200} placeholder="Vacation" />
      </div>
      <Button type="submit" variant="outline" className="justify-self-start" disabled={pending}>{pending ? 'Adding…' : 'Add time off'}</Button>
    </form>
  )
}
