import Link from 'next/link'
import { cn } from '@/lib/utils'
import { layoutByDay, sameDay, toKey, visibleHours, weekday, type CalDate } from '@/lib/calendar-view'
import type { Interval } from '@/lib/slots'
import { timeRange } from '@/lib/booking/when'
import { MonthSpot, WeekSpots } from './book-spot'
import { ScrollToDay } from './scroll-to-day'

// Week and month views of the Bookings page. Server-rendered; every control is a link, and empty spots book a guest (D-127).

export interface CalendarEvent extends Interval {
  id: string
  title: string
  detail: string
  /** Where clicking the event goes, if anywhere. */
  href?: string
  tone: 'call' | 'coaching' | 'unpaid' | 'request'
}

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
/**
 * On wider screens the week grid stretches to fill the space left in the window (the page lays itself
 * out as a full-height column), so a whole working day is visible without scrolling. Phones get a
 * fixed height, since the app's menu sits above the page there.
 */
const GRID_HEIGHT = 'h-[28rem] md:h-auto md:min-h-[16rem] md:flex-1'
const toneClass: Record<CalendarEvent['tone'], string> = {
  // Solid tints (mixed with the card colour) so Google busy stripes don't show through.
  call: 'bg-[color-mix(in_oklab,var(--primary)_14%,var(--card))] border-primary text-foreground hover:bg-[color-mix(in_oklab,var(--primary)_22%,var(--card))]',
  coaching: 'bg-[color-mix(in_oklab,var(--color-violet-500)_14%,var(--card))] border-violet-500 text-foreground hover:bg-[color-mix(in_oklab,var(--color-violet-500)_22%,var(--card))]',
  unpaid: 'bg-[color-mix(in_oklab,var(--color-amber-500)_16%,var(--card))] border-amber-500 text-foreground hover:bg-[color-mix(in_oklab,var(--color-amber-500)_24%,var(--card))]',
  // Not booked yet (D-105).
  request: 'bg-card border border-dashed border-l-solid border-amber-500 text-foreground hover:bg-muted',
}
const dotClass: Record<CalendarEvent['tone'], string> = { call: 'bg-primary', coaching: 'bg-violet-500', unpaid: 'bg-amber-500', request: 'border border-amber-500' }
const busyClass = 'bg-[repeating-linear-gradient(135deg,var(--muted)_0_6px,transparent_6px_12px)] border border-dashed border-muted-foreground/30'

function EventChip({ event, timeZone, className, style, children }: { event: CalendarEvent; timeZone: string; className?: string; style?: React.CSSProperties; children: React.ReactNode }) {
  const cls = cn('block overflow-hidden rounded-md border-l-[3px] px-1.5 py-0.5 text-left text-[11px] leading-tight transition-colors', toneClass[event.tone], className)
  const title = `${timeRange(event.start, event.end, timeZone)} · ${event.title} · ${event.detail}`
  return event.href
    ? <Link href={event.href} className={cls} style={style} title={title} aria-label={title}>{children}</Link>
    : <div className={cls} style={style} title={title}>{children}</div>
}

export function WeekView({ days, events, busy, timeZone, today, anchor, now, canBook }: {
  days: CalDate[]; events: CalendarEvent[]; busy: Interval[]; timeZone: string; today: CalDate; /** The day to open on where they don’t all fit. */ anchor: CalDate; now: Date; /** Empty spots book a guest. */ canBook: boolean
}) {
  const eventDays = layoutByDay(events, days, timeZone)
  const busyDays = layoutByDay(busy, days, timeZone)
  const { first, last } = visibleHours([...eventDays.values(), ...busyDays.values()].flat())
  const hours = last - first
  // Positions are percentages of the grid's height, so the whole day fits the window (see GRID_HEIGHT).
  const pct = (minute: number) => ((minute - first * 60) / (hours * 60)) * 100
  const top = (minute: number) => `${pct(minute)}%`
  const span = (start: number, end: number) => `max(${end - start < 30 ? 16 : 20}px, ${pct(end) - pct(start)}%)`
  const hourLabel = (h: number) => new Intl.DateTimeFormat('en-US', { hour: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(2000, 0, 1, h)))
  const nowParts = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(now)
  const nowMinute = Number(nowParts.find((p) => p.type === 'hour')?.value) * 60 + Number(nowParts.find((p) => p.type === 'minute')?.value)

  return (
    <ScrollToDay day={days.findIndex((d) => sameDay(d, anchor))} className="bg-card relative flex flex-col overflow-x-auto rounded-xl border shadow-xs md:min-h-0 md:flex-1">
      <div className="flex min-w-[720px] flex-col md:h-full">
        <div className="grid shrink-0 grid-cols-[3.5rem_repeat(7,minmax(0,1fr))] border-b">
          <div data-hours className="bg-card sticky left-0 z-30" />
          {days.map((d, i) => {
            const isToday = sameDay(d, today)
            return (
              <div key={toKey(d)} data-day={i} className="grid justify-items-center gap-0.5 border-l py-2 text-center">
                <span className="text-muted-foreground text-xs">{WEEKDAY_SHORT[weekday(d)]}</span>
                <span className={cn('grid size-7 place-items-center rounded-full text-sm font-medium', isToday && 'bg-primary text-primary-foreground')}>{d.day}</span>
              </div>
            )
          })}
        </div>
        <div className={cn('grid grid-cols-[3.5rem_repeat(7,minmax(0,1fr))]', GRID_HEIGHT)}>
          <div className="bg-card sticky left-0 z-30">
            {Array.from({ length: hours }, (_, i) => (
              <span key={i} className="text-muted-foreground absolute right-2 -translate-y-1/2 text-[10px]" style={{ top: `${(i / hours) * 100}%` }}>{i === 0 ? '' : hourLabel(first + i)}</span>
            ))}
          </div>
          {days.map((d) => {
            const key = toKey(d)
            return (
              <div key={key} className="relative border-l" style={{ backgroundImage: 'linear-gradient(to bottom, var(--border) 1px, transparent 1px)', backgroundSize: `100% ${100 / hours}%` }}>
                {canBook && key >= toKey(today) && <WeekSpots day={key} first={first} last={last} timeZone={timeZone} />}
                {(busyDays.get(key) ?? []).map((s, i) => (
                  <div key={i} className={cn('absolute inset-x-0.5 overflow-hidden rounded-sm', busyClass)} style={{ top: top(s.start), height: `max(4px, ${pct(s.end) - pct(s.start)}%)` }}
                    title={`Busy on Google Calendar · ${timeRange(s.item.start, s.item.end, timeZone)}`}>
                    {s.end - s.start >= 30 && <span className="text-muted-foreground block px-1.5 pt-0.5 text-[10px]">Busy</span>}
                  </div>
                ))}
                {(eventDays.get(key) ?? []).map((s) => (
                  <EventChip key={s.item.id + key} event={s.item} timeZone={timeZone} className="absolute z-10 shadow-xs [container-type:size]"
                    style={{ top: top(s.start), height: span(s.start, s.end), left: `calc(${(s.lane / s.lanes) * 100}% + 2px)`, width: `calc(${100 / s.lanes}% - 4px)` }}>
                    <span className="block truncate font-medium">{s.item.title}</span>
                    {/* Only where there's room for a second line. */}
                    <span className="text-muted-foreground hidden truncate [@container(min-height:1.75rem)]:block">{timeRange(s.item.start, s.item.end, timeZone)}</span>
                  </EventChip>
                ))}
                {sameDay(d, today) && nowMinute >= first * 60 && nowMinute <= last * 60 && (
                  <div className="pointer-events-none absolute inset-x-0 z-20 border-t-2 border-red-500" style={{ top: top(nowMinute) }}>
                    <span className="absolute -top-[5px] -left-[5px] size-2 rounded-full bg-red-500" />
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </ScrollToDay>
  )
}

export function MonthView({ days, month, events, busy, timeZone, today, dayHref, canBook }: {
  days: CalDate[]; month: number; events: CalendarEvent[]; busy: Interval[]; timeZone: string; today: CalDate; dayHref: (d: CalDate) => string; canBook: boolean
}) {
  const eventDays = layoutByDay(events, days, timeZone)
  const busyDays = layoutByDay(busy, days, timeZone)
  const time = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit' })
  const MAX = 3
  const dayLabel = (d: CalDate, n: number) => `${new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(d.year, d.month - 1, d.day)))}${n ? `, ${n} ${n === 1 ? 'booking' : 'bookings'}` : ''}`
  return (
    <div className="bg-card overflow-hidden rounded-xl border shadow-xs">
      <div className="grid grid-cols-7 border-b">
        {WEEKDAY_SHORT.map((w) => <div key={w} className="text-muted-foreground py-2 text-center text-xs">{w}</div>)}
      </div>
      <div className="grid grid-cols-7">
        {days.map((d, i) => {
          const key = toKey(d)
          const items = eventDays.get(key) ?? []
          const busyCount = (busyDays.get(key) ?? []).length
          const outside = d.month !== month
          return (
            <div key={key} className={cn('relative min-h-16 min-w-0 border-b p-1 sm:min-h-28 sm:p-1.5', i % 7 !== 0 && 'border-l', i >= days.length - 7 && 'border-b-0', outside && 'bg-muted/30')}>
              {canBook && key >= toKey(today) && <MonthSpot day={key} timeZone={timeZone} />}
              {/* The whole day opens on a phone. */}
              <Link href={dayHref(d)} aria-label={dayLabel(d, items.length)} className={cn('mb-1 grid size-6 place-items-center rounded-full text-xs hover:bg-muted sm:relative max-sm:mx-auto max-sm:after:absolute max-sm:after:inset-0',
                sameDay(d, today) && 'bg-primary text-primary-foreground hover:bg-primary', outside && !sameDay(d, today) && 'text-muted-foreground')}>{d.day}</Link>
              {items.length > 0 && (
                <div aria-hidden="true" className="flex flex-wrap items-center justify-center gap-0.5 sm:hidden">
                  {items.slice(0, items.length > MAX + 1 ? MAX - 1 : MAX + 1).map((s) => <span key={s.item.id} className={cn('size-1.5 rounded-full', dotClass[s.item.tone])} />)}
                  {items.length > MAX + 1 && <span className="text-muted-foreground text-[10px] leading-none">+{items.length - MAX + 1}</span>}
                </div>
              )}
              <div className="@container relative hidden gap-0.5 sm:grid">
                {items.slice(0, MAX).map((s) => (
                  <EventChip key={s.item.id} event={s.item} timeZone={timeZone} className="truncate whitespace-nowrap">
                    {/* Narrow days only have room for the name. */}
                    <span className="tabular-nums @max-[6.5rem]:hidden">{time.format(s.item.start)} </span><span className="font-medium">{s.item.title}</span>
                  </EventChip>
                ))}
                {items.length > MAX && <Link href={dayHref(d)} className="text-muted-foreground px-1 text-[11px] hover:underline">+{items.length - MAX} more</Link>}
                {busyCount > 0 && (
                  <Link href={dayHref(d)} aria-label={`Busy on Google Calendar${busyCount > 1 ? ` (${busyCount} times)` : ''}`}
                    className={cn('text-muted-foreground block truncate rounded-sm px-1.5 py-0.5 text-[10px]', busyClass)}>
                    Busy{busyCount > 1 ? ` ×${busyCount}` : ''}
                  </Link>
                )}
              </div>
              {/* Just the striped bar on phones; there's no room for words. */}
              {busyCount > 0 && <div aria-hidden="true" className={cn('mt-1 h-2 rounded-sm sm:hidden', busyClass)} />}
            </div>
          )
        })}
      </div>
    </div>
  )
}
