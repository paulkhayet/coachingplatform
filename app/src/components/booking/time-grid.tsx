'use client'

import dynamic from 'next/dynamic'
import { useEffect, useMemo, useState } from 'react'
import { groupByDay } from '@/lib/booking/schemas'
import { timeZoneLabel } from '@/lib/time-zones'

/** The viewer's own time zone, known only in the browser (null until mounted). */
export function useGuestTimezone() {
  const [tz, setTz] = useState<string | null>(null)
  useEffect(() => setTz(Intl.DateTimeFormat().resolvedOptions().timeZone), [])
  return tz
}

/** The shape of the month while it loads, so nothing jumps when it arrives. */
export function SlotsLoading() {
  return (
    <div role="status" className="@container">
      <span className="sr-only">Loading times…</span>
      <div aria-hidden="true" className="grid animate-pulse gap-6 @xl:grid-cols-[minmax(0,1fr)_11rem] @xl:gap-8">
        <div className="mx-auto grid w-full max-w-md gap-1.5">
          <span className="bg-muted mx-auto my-3.5 h-4 w-32 rounded" />
          <span className="h-5" />
          {Array.from({ length: 5 }, (_, week) => (
            <span key={week} className="grid grid-cols-7 place-items-center">
              {Array.from({ length: 7 }, (_, day) => <span key={day} className="bg-muted size-[min(--spacing(11),calc(100cqw/7))] scale-75 rounded-full" />)}
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}

// Only loaded once someone wants to move a booking.
const SlotPicker = dynamic(() => import('./slot-picker').then((m) => m.SlotPicker), { loading: SlotsLoading })

/** A month and the chosen day's times, opened on the first free day, counting from `from` ("2026-11-09") if there is one. Calls onPick with the chosen ISO start. */
export function TimeGrid({ starts, outside, tz, from, onDay, onPick }: { starts: string[]; /** Which of them are outside the usual hours (D-163). */ outside?: Set<string>; tz: string; from?: string; onDay?: (day: string) => void; onPick: (iso: string) => void }) {
  const first = useMemo(() => {
    const days = [...groupByDay(starts, tz).keys()].sort()
    return days.find((d) => !from || d >= from) ?? days.at(-1) ?? null
  }, [starts, tz, from])
  const [day, setDay] = useState<string | null>(first)
  return <SlotPicker starts={starts} tz={tz} day={day} outside={outside} onDay={(d) => { setDay(d ?? first); if (d) onDay?.(d) }} onPick={onPick} under={<p className="text-muted-foreground text-xs">Times are in {timeZoneLabel(tz)}.</p>} />
}
