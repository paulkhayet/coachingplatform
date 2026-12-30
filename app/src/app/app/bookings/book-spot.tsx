'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import Link from 'next/link'
import { CircleCheck, Plus } from 'lucide-react'
import { StatusHeader } from '@/components/booking/guest-frame'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Bar } from '@/components/ui/loading'
import { cn } from '@/lib/utils'
import { zonedTime } from '@/lib/zoned-time'
import { addBooking, loadBookingChoices, type AddBookingState, type BookingChoices } from './new/actions'
import { choiceClass, Choices } from './new/choices'
import { AddBookingForm, SPOT_MINUTES, type Spot } from './new/form'

// Clicking an empty spot on the calendar opens Book for a guest over it, with that time filled in (D-127). It's a
// shortcut for a mouse or a finger: the button at the top of the page does the same from a keyboard.

/** A day in the week view. It lies under the bookings, so only empty spots reach it. */
export function WeekSpots({ day, first, last, timeZone }: { day: string; /** The hours shown. */ first: number; last: number; timeZone: string }) {
  const [over, setOver] = useState<number | null>(null)
  const [spot, setSpot] = useState<Spot | null>(null)
  const startOf = (minute: number) => {
    const [y, m, d] = day.split('-').map(Number)
    return zonedTime(y, m, d, minute, timeZone)
  }
  /** The half hour under the pointer, unless it has gone by. */
  const minuteAt = (event: React.MouseEvent<HTMLElement>) => {
    const { top, height } = event.currentTarget.getBoundingClientRect()
    const halves = (last - first) * (60 / SPOT_MINUTES)
    const minute = first * 60 + Math.min(halves - 1, Math.max(0, Math.floor(((event.clientY - top) / height) * halves))) * SPOT_MINUTES
    return startOf(minute).getTime() > Date.now() ? minute : null
  }
  const pct = (minutes: number) => `${(minutes / ((last - first) * 60)) * 100}%`
  return (
    <>
      <div
        aria-hidden="true"
        data-spots={day}
        className={cn('absolute inset-0', over !== null && 'cursor-pointer')}
        onPointerMove={(event) => event.pointerType === 'mouse' && setOver(minuteAt(event))}
        onPointerLeave={() => setOver(null)}
        onClick={(event) => {
          const minute = minuteAt(event)
          if (minute !== null) setSpot({ day, start: startOf(minute).toISOString() })
        }}
      >
        {over !== null && (
          <span className="border-primary/40 bg-primary/10 text-primary absolute inset-x-0.5 flex items-start gap-1 overflow-hidden rounded-md border px-1.5 py-0.5 text-[11px] leading-tight font-medium" style={{ top: pct(over - first * 60), height: pct(SPOT_MINUTES) }}>
            <Plus className="mt-px size-3 shrink-0" />{new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit' }).format(startOf(over))}
          </span>
        )}
      </div>
      {spot && <BookForGuest spot={spot} timeZone={timeZone} onClose={() => setSpot(null)} />}
    </>
  )
}

/** A day in the month view, which opens on that day's free times. On phones the day opens its week instead. */
export function MonthSpot({ day, timeZone }: { day: string; timeZone: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <div aria-hidden="true" data-spots={day} onClick={() => setOpen(true)} className="group/spot hover:bg-primary/5 absolute inset-0 cursor-pointer transition-colors max-sm:hidden">
        <span className="text-primary absolute top-1.5 right-1.5 hidden h-6 items-center gap-0.5 pr-1 text-[11px] font-medium group-hover/spot:flex"><Plus className="size-3" />Book</span>
      </div>
      {open && <BookForGuest spot={{ day }} timeZone={timeZone} onClose={() => setOpen(false)} />}
    </>
  )
}

function BookForGuest({ spot, timeZone, onClose }: { spot: Spot; timeZone: string; onClose: () => void }) {
  const [choices, setChoices] = useState<BookingChoices | null>(null)
  const [failed, setFailed] = useState(false)
  const [booked, setBooked] = useState<AddBookingState['booked']>()
  const [loading, startLoading] = useTransition()
  const load = (wanted: Parameters<typeof loadBookingChoices>[0]) => startLoading(async () => {
    try {
      const next = await loadBookingChoices(wanted)
      startLoading(() => { setChoices(next); setFailed(false) })
    } catch {
      startLoading(() => setFailed(true))
    }
  })
  const asked = useRef(false)
  useEffect(() => {
    if (asked.current) return
    asked.current = true
    load({})
  })
  const { types = [], type, offer } = choices ?? {}
  const wanted = { type: type?.id, minutes: offer?.minutes, host: offer?.host }
  const moment = (iso: string) => new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(iso))
  const body = useRef<HTMLDivElement>(null)
  const chip = (label: string, current: boolean, change: typeof wanted) => (
    <button key={label} type="button" aria-pressed={current} disabled={loading} onClick={() => !current && load(change)} className={choiceClass(current)}>{label}</button>
  )

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        // Wide enough for a day's times beside the month.
        className="has-data-picking:max-w-2xl"
        // Nothing to read out first, so start at the top and not on the button that closes it.
        onOpenAutoFocus={(event) => { event.preventDefault(); (event.currentTarget as HTMLElement).focus() }}
        // A click beside it doesn't throw away what they've typed.
        onPointerDownOutside={(event) => { if (!booked && [...(body.current?.querySelectorAll<HTMLInputElement>('input:not([type=hidden])') ?? [])].some((i) => i.value.trim())) event.preventDefault() }}
      >
        {booked ? <>
          <DialogTitle className="sr-only">Booked</DialogTitle>
          <DialogDescription asChild className="text-foreground"><div role="status"><StatusHeader as="h2" icon={CircleCheck} tone="success" title={`${booked.name} is booked`}>{booked.title}, {moment(booked.start)}. We’ve emailed them the confirmation.</StatusHeader></div></DialogDescription>
          <div className="flex flex-wrap justify-center gap-2">
            <DialogClose asChild><Button type="button" autoFocus>Done</Button></DialogClose>
            <Button asChild variant="outline"><Link href={`/app/bookings/${booked.id}`}>See the booking</Link></Button>
          </div>
        </> : <>
          <div className="grid gap-1">
            <DialogTitle>Book for a guest</DialogTitle>
            <DialogDescription>We’ll email them the confirmation, with a link to change or cancel it.</DialogDescription>
          </div>
          <div ref={body} aria-busy={loading} className={cn('grid grid-cols-1 gap-5 transition-opacity', loading && choices && 'opacity-60')}>
            {failed && <Alert variant="destructive"><AlertDescription>Something went wrong and we couldn’t load your free times. Close this and try again.</AlertDescription></Alert>}
            {!choices && !failed && <Loading time={spot.start && moment(spot.start)} />}
            {choices && types.length === 0 && (
              <div className="grid justify-items-start gap-3 text-sm">
                <p>There’s nothing to book yet. You need an event type that’s live and that you host.</p>
                <Button asChild variant="outline"><Link href="/app/booking-pages">Event types</Link></Button>
              </div>
            )}
            {type && (types.length > 1
              ? <Choices label="Event type">{types.map((t) => chip(t.title, t.id === type.id, { type: t.id, minutes: undefined, host: undefined }))}</Choices>
              : <p className="text-sm font-medium break-words">{type.title}</p>)}
            {type && !offer && <Alert variant="warning"><AlertDescription>Nobody can host this event type right now. Check who hosts it in <Link href={`/app/booking-pages/${type.id}`} className="underline">its settings</Link>.</AlertDescription></Alert>}
            {type && offer && <>
              {offer.lengths.length > 1 && <Choices label="Length">{offer.lengths.map((n) => chip(`${n} minutes`, n === offer.minutes, { ...wanted, minutes: n }))}</Choices>}
              {offer.hosts.length > 0 && <Choices label="Host">{[{ id: undefined, name: 'Whoever’s free' }, ...offer.hosts].map((p) => chip(p.name, p.id === offer.host, { ...wanted, host: p.id }))}</Choices>}
              <AddBookingForm spot={spot} starts={offer.starts} others={offer.others} calendarUnavailable={offer.calendarUnavailable} tz={offer.tz} askPhone={offer.askPhone} price={offer.price}
                action={addBooking.bind(null, { type: type.id, minutes: offer.minutes, host: offer.host, stay: true })} onBooked={setBooked} onTaken={() => load(wanted)} />
            </>}
          </div>
        </>}
      </DialogContent>
    </Dialog>
  )
}

/** The time they clicked shows straight away; the rest takes the shape it will have. */
function Loading({ time }: { time?: string }) {
  return (
    <div role="status" className="grid gap-5">
      <span className="sr-only">Loading…</span>
      <div aria-hidden="true" className="grid animate-pulse gap-2"><Bar className="h-3.5 w-20" /><div className="flex flex-wrap gap-2"><Bar className="h-8.5 w-36 rounded-md" /><Bar className="h-8.5 w-28 rounded-md" /></div></div>
      {time && <p className="bg-muted/50 rounded-lg border px-4 py-3 text-sm font-medium">{time}</p>}
      <div aria-hidden="true" className="grid animate-pulse gap-4">{[0, 1].map((i) => <div key={i} className="grid gap-2"><Bar className="h-3.5 w-24" /><Bar className="h-9 rounded-md" /></div>)}</div>
    </div>
  )
}
