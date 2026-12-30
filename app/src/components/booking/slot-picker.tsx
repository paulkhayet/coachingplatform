'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import type { DayButton } from 'react-day-picker'
import { Button } from '@/components/ui/button'
import { Calendar, CalendarDayButton } from '@/components/ui/calendar'
import { placesLeft } from '@/lib/booking/group'
import { groupByDay } from '@/lib/booking/schemas'
import { cn } from '@/lib/utils'
import { zonedParts } from '@/lib/zoned-time'
import { bringIntoView } from './bring-into-view'

/** "2026-11-09" for a calendar day as react-day-picker hands it over (midnight, browser-local). */
const localKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
/** The calendar cell (browser-local date) for a "2026-11-09" day key in the chosen time zone. */
const keyToDate = (key: string) => {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/**
 * A month with its open days picked out, and the chosen day's times: beside it where there's room, and under it
 * where there isn't. Guests book with it, and everyone moves bookings with it.
 */
export function SlotPicker({ starts, outside, tz, day, onDay, onPick, picked, left, empty = 'No open times in this time zone.', under }: {
  /** Open start times, as ISO text. */
  starts: string[]
  /** The ones outside the usual hours (D-163), which look quieter. The day's times then open around the usual ones. */
  outside?: Set<string>
  tz: string
  /** The chosen day, like "2026-11-09". The parent keeps it, so it's still there after coming back. */
  day: string | null
  onDay: (day: string | null) => void
  onPick: (iso: string) => void
  /** Where several can be chosen (D-168), the ones that are. */
  picked?: Set<string>
  /** For a group event (D-102), how many places each start time has left. */
  left?: Record<string, number>
  empty?: string
  /** Shown under the month, e.g. the time zone. */
  under?: React.ReactNode
}) {
  const timesRef = useRef<HTMLDivElement>(null)
  const days = useMemo(() => groupByDay(starts, tz), [starts, tz])
  const keys = useMemo(() => [...days.keys()].sort(), [days])
  const [month, setMonth] = useState<Date | undefined>(day ? keyToDate(day) : undefined)
  // The day it is in the time zone shown, which can differ from the device's.
  const today = keyToDate([...groupByDay([new Date().toISOString()], tz).keys()][0]!)
  const shownMonth = month ?? (keys[0] ? keyToDate(keys[0]) : today)

  // A day can vanish when the time zone or length changes; drop the choice if so.
  useEffect(() => {
    if (day && !days.has(day)) onDay(null)
  }, [day, days, onDay])

  // A day round the clock starts at midnight, which is rarely what anyone wants: open the list where the usual times
  // start, or in the morning. It only scrolls where it's beside the month.
  const listRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!outside) return
    // Once it's laid out: until then it's still three across.
    const frame = requestAnimationFrame(() => {
      const list = listRef.current
      if (!list) return
      const times = [...list.querySelectorAll<HTMLElement>('[data-start]')]
      const first = times.find((b) => !outside.has(b.dataset.start!)) ?? times.find((b) => zonedParts(new Date(b.dataset.start!), tz).hour >= 8)
      if (first) list.scrollTop += first.getBoundingClientRect().top - list.getBoundingClientRect().top - 4
    })
    return () => cancelAnimationFrame(frame)
  }, [day, outside, tz])

  const longDay = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'long', month: 'long', day: 'numeric' })
  const time = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' })
  const times = day ? (days.get(day) ?? []) : []

  return (
    <div className="@container">
      <div className="grid gap-6 @xl:grid-cols-[minmax(0,1fr)_11rem] @xl:gap-8">
        <div className="grid grid-cols-1 content-start gap-4">
          <Calendar
            mode="single"
            // Full-size days where seven fit, and smaller ones in narrow spots.
            className="mx-auto w-full max-w-md p-0 [--cell-size:min(--spacing(11),calc(100cqw/7))]"
            classNames={{ root: 'w-full', today: '', weekday: 'text-muted-foreground flex-1 text-xs font-medium select-none', week: 'mt-1.5 flex w-full', day: 'group/day relative flex h-(--cell-size) w-full items-center justify-center p-0 text-center select-none' }}
            showOutsideDays={false}
            today={today}
            month={shownMonth}
            onMonthChange={setMonth}
            startMonth={keys[0] ? keyToDate(keys[0]) : undefined}
            endMonth={keys.at(-1) ? keyToDate(keys.at(-1)!) : undefined}
            selected={day ? keyToDate(day) : undefined}
            onSelect={(d) => {
              if (!d) return
              onDay(localKey(d))
              // Where the times are under the month, they can be off the screen.
              requestAnimationFrame(() => bringIntoView(timesRef.current))
            }}
            disabled={(d) => !days.has(localKey(d))}
            formatters={{ formatWeekdayName: (d) => d.toLocaleDateString('en-US', { weekday: 'short' }) }}
            components={{ DayButton: OpenDayButton }}
          />
          {keys.length === 0 && <p className="text-muted-foreground text-center text-sm">{empty}</p>}
          {under}
        </div>
        {/* The space is kept from the start, so the month doesn't jump sideways when a day is chosen. */}
        <div ref={timesRef} aria-live="polite" className={cn('scroll-mt-4 content-start gap-3', times.length ? 'grid' : 'hidden @xl:grid')}>
          {times.length ? (
            <>
              <p className="flex min-h-(--row) items-center text-sm font-medium [--row:1.5rem] @xl:[--row:2.75rem]">{longDay.format(new Date(times[0]))}</p>
              <div key={day} ref={listRef} className="animate-in fade-in grid grid-cols-3 gap-2 duration-150 @xl:-m-1 @xl:max-h-[21rem] @xl:grid-cols-1 @xl:overflow-y-auto @xl:p-1">
                {times.map((s) => (
                  <Button key={s} type="button" variant="outline" data-start={s} aria-pressed={picked && picked.has(s)} className={cn('border-primary/35 text-primary hover:border-primary hover:bg-primary hover:text-primary-foreground dark:hover:bg-primary h-11 w-full flex-col gap-0 px-1 font-semibold shadow-none', outside?.has(s) && 'text-muted-foreground border-border border-dashed font-medium', picked?.has(s) && 'border-primary bg-primary text-primary-foreground dark:bg-primary')} onClick={() => onPick(s)}>
                    {time.format(new Date(s))}
                    {outside?.has(s) && <span className="sr-only">, outside the usual hours</span>}
                    {left && <span className="text-xs leading-tight font-normal">{placesLeft(left[s] ?? 0)}</span>}
                  </Button>
                ))}
              </div>
            </>
          ) : keys.length > 0 && <p className="text-muted-foreground flex min-h-11 items-center text-sm">Choose a day to see its times.</p>}
        </div>
      </div>
    </div>
  )
}

/** Days with open times read as choosable: tinted and bold. The chosen day is filled, and today has a dot. */
function OpenDayButton(props: React.ComponentProps<typeof DayButton>) {
  const { modifiers } = props
  const open = !modifiers.disabled && !modifiers.outside && !modifiers.selected
  return (
    <CalendarDayButton
      {...props}
      className={cn(
        'mx-auto size-(--cell-size) rounded-full text-sm transition-colors',
        open && 'bg-accent text-accent-foreground hover:bg-primary/15 font-semibold',
        modifiers.selected && 'font-semibold',
        modifiers.today && 'relative after:absolute after:bottom-1.5 after:size-1 after:rounded-full after:bg-current',
        props.className,
      )}
    />
  )
}
