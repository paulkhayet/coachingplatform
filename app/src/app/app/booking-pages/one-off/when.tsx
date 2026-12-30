'use client'

import { Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Choice } from '@/components/ui/choice'
import { DateField } from '@/components/ui/date-field'
import { FieldError, Hint } from '@/components/ui/field'
import { TimeField } from '@/components/ui/time-field'
import { MAX_OPEN_TIMES, type TypedTime } from '@/lib/booking/open-times'

/** When a one-off can be booked (D-167): times picked just for it, or whenever its host is usually free. */
export function WhenCard({ exact, onExact, times, onTimes, today, zone, error }: { exact: boolean; onExact: (on: boolean) => void; times: TypedTime[]; onTimes: (t: TypedTime[]) => void; /** "2027-01-05", where whoever fills this in is. */ today: string; /** What their time zone is called. */ zone: string; error?: string }) {
  const change = (i: number, patch: Partial<TypedTime>) => onTimes(times.map((t, j) => (j === i ? { ...t, ...patch } : t)))
  return (
    <Card>
      <CardContent className="grid grid-cols-1 gap-4">
        <h2 className="font-semibold">When</h2>
        <input type="hidden" name="openTimes" value={exact ? JSON.stringify(times) : ''} />
        <div className="grid gap-2.5">
          <Choice type="radio" name="whenMode" value="exact" checked={exact} onChange={() => onExact(true)} hint="Offered exactly as you pick them, in or out of the usual hours. Busy times are still left out.">At times you pick</Choice>
          <Choice type="radio" name="whenMode" value="usual" checked={!exact} onChange={() => onExact(false)}>Whenever the host is usually free</Choice>
        </div>
        {exact && (
          <div className="grid grid-cols-1 gap-3 border-t pt-4">
            <ul className="grid grid-cols-1 gap-3 sm:gap-2">
              {times.map((t, i) => (
                <li key={i} className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto] items-center gap-2 text-sm sm:justify-start sm:grid-cols-[minmax(0,13rem)_minmax(0,8rem)_auto_minmax(0,8rem)_auto]">
                  <DateField aria-label={`Day ${i + 1}`} value={t.date} min={today} invalid={Boolean(error) && !t.date} onChange={(date) => change(i, { date })} className="max-sm:col-span-full" />
                  <TimeField aria-label={`Start ${i + 1}`} value={t.start} onChange={(start) => change(i, { start })} />
                  <span className="text-muted-foreground">to</span>
                  <TimeField aria-label={`End ${i + 1}`} value={t.end} after={t.start} onChange={(end) => change(i, { end })} />
                  <Button type="button" variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={`Remove time ${i + 1}`} disabled={times.length === 1} onClick={() => onTimes(times.filter((_, j) => j !== i))}><Trash2 /></Button>
                </li>
              ))}
            </ul>
            {times.length < MAX_OPEN_TIMES && <Button type="button" variant="ghost" size="sm" className="text-primary -ml-2.5 justify-self-start" onClick={() => onTimes([...times, { ...times[times.length - 1], date: '' }])}><Plus /> Add a time</Button>}
            {error ? <FieldError>{error}</FieldError> : <Hint>In your time zone, {zone}. They see it in theirs.</Hint>}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
