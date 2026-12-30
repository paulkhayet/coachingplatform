'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, CalendarDays, CalendarPlus, ChevronDown, ChevronLeft, ChevronRight, CircleCheck, Clock, CreditCard, Globe, MapPin, Pointer, Video } from 'lucide-react'
import { bringIntoView } from '@/components/booking/bring-into-view'
import { Fact, PLACES } from '@/components/booking/fact'
import { DetailRow, Details, StatusHeader } from '@/components/booking/guest-frame'
import { WhenRow } from '@/components/booking/when-row'
import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Field, TextField } from '@/components/ui/field'
import { Textarea } from '@/components/ui/textarea'
import { formatCents } from '@/lib/booking/money'
import { plainTime, timeRange } from '@/lib/booking/when'
import { guestZoneLabel, US_TIME_ZONES, WORLD_ZONES } from '@/lib/time-zones'
import { cn } from '@/lib/utils'
import { localDay } from '@/lib/zoned-time'
import { sampleMonth, sampleStarts, type Example } from './sample'

// A booking page to try on the home page (D-126). It works like the real one, b/[business]/[page]/picker.tsx, with
// made-up hosts and a made-up calendar; keep the two in step. Nothing typed here is sent or kept.

const MONTHS = 2
const zones = [...US_TIME_ZONES, ...WORLD_ZONES]
const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }

export function BookingDemo({ now, example, tried, onTry }: {
  /** When the page was made, so the browser starts from the same month. */
  now: number
  example: Example
  /** They've used it, so they know they can. */
  tried: boolean
  onTry: () => void
}) {
  const { host, title: event, minutes, place } = example
  const price = example.priceCents === undefined ? null : formatCents(example.priceCents)
  const months = useMemo(() => Array.from({ length: MONTHS }, (_, i) => sampleMonth(new Date(now), i)), [now])
  const [page, setPage] = useState(0)
  const month = months[page]
  const keyOf = (day: number) => new Date(Date.UTC(month.year, month.month, day)).toISOString().slice(0, 10)

  // The host keeps the visitor's hours, so the day starts at nine wherever they are. Choosing another time zone moves the times.
  const [local, setLocal] = useState<{ zone: string; time: Date } | null>(null)
  useEffect(() => {
    const look = () => setLocal({ zone: Intl.DateTimeFormat().resolvedOptions().timeZone, time: new Date() })
    look()
    const timer = setInterval(look, 60_000)
    return () => clearInterval(timer)
  }, [])
  const home = local?.zone ?? 'America/Los_Angeles'
  const [zone, setZone] = useState<string | null>(null)
  const tz = zone ?? home
  const clock = (time: Date, timeZone: string) => plainTime(new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit' }).format(time))
  const nowIn = (timeZone: string) => (local ? clock(local.time, timeZone) : '10:30 AM')

  const days = useMemo(() => {
    const found = new Map<string, Date[]>()
    for (const start of months.flatMap((m) => sampleStarts(m, home))) found.set(localDay(start, tz), [...(found.get(localDay(start, tz)) ?? []), start])
    return found
  }, [months, home, tz])

  const [day, setDay] = useState(() => keyOf(month.tuesday))
  const [chosen, setChosen] = useState<Date | null>(null)
  const [guest, setGuest] = useState<{ name: string; email: string } | null>(null)
  const [errors, setErrors] = useState<{ name?: string; email?: string }>({})
  const end = chosen && new Date(chosen.getTime() + minutes * 60_000)
  const times = days.get(day) ?? []

  // Where the two halves are side by side, the box never gets shorter, so the page under it stays put.
  const box = useRef<HTMLDivElement>(null)
  const [held, setHeld] = useState(0)
  const hold = () => setHeld((h) => Math.max(h, box.current?.offsetHeight ?? 0))

  // Each step takes the place of the one before. Go to its start, for people using a keyboard or a screen reader too.
  const panel = useRef<HTMLDivElement>(null)
  const timesRef = useRef<HTMLDivElement>(null)
  const goTo = (change: () => void) => {
    hold()
    change()
    requestAnimationFrame(() => {
      panel.current?.focus({ preventScroll: true })
      bringIntoView(panel.current)
    })
  }

  // Until someone tries it, a hand taps one of the times whenever they come into view, so it doesn't pass for a picture (D-149).
  const [inView, setInView] = useState(false)
  useEffect(() => {
    if (tried || !timesRef.current) return
    const watch = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.6, rootMargin: '-72px 0px 0px' })
    watch.observe(timesRef.current)
    return () => watch.disconnect()
  }, [tried])
  const hint = inView && !tried

  const open = Array.from({ length: month.length }, (_, i) => i + 1).filter((d) => days.has(keyOf(d)))
  // One stop for the Tab key; the arrow keys move between days from there.
  const stop = open.find((d) => keyOf(d) === day) ?? open[0]
  const onArrow = (event: React.KeyboardEvent, from: number) => {
    const by = steps[event.key]
    if (!by) return
    event.preventDefault()
    const to = by > 0 ? open.find((d) => d >= from + by) : open.findLast((d) => d <= from + by)
    if (to) event.currentTarget.closest('[role=grid]')?.querySelector<HTMLElement>(`[data-day="${to}"]`)?.focus()
  }
  const cells = [...Array<null>(month.blanks).fill(null), ...Array.from({ length: month.length }, (_, i) => i + 1)]
  const weeks = Array.from({ length: Math.ceil(cells.length / 7) }, (_, i) => Array.from({ length: 7 }, (_, d) => cells[i * 7 + d] ?? null))
  const title = month.format(1, { month: 'long', year: 'numeric' })
  const turn = (by: number) => { hold(); setPage(page + by) }
  const arrow = 'focus-ring hover:bg-muted -mx-2.5 grid size-9 place-items-center rounded-md transition-colors disabled:pointer-events-none'

  const book = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const typed = new FormData(event.currentTarget)
    const [name, email] = ['demo-name', 'demo-email'].map((k) => String(typed.get(k)).trim())
    const wrong = { name: name ? undefined : 'Enter your name', email: /^\S+@\S+\.\S+$/.test(email) ? undefined : 'Enter a valid email address' }
    setErrors(wrong)
    if (wrong.name || wrong.email) return document.getElementById(wrong.name ? 'demo-name' : 'demo-email')?.focus()
    goTo(() => setGuest({ name, email }))
  }

  return (
    <div ref={box} onClickCapture={onTry} onChangeCapture={onTry} style={{ '--held': `${held}px` } as React.CSSProperties} className="grid @4xl:min-h-(--held) @4xl:grid-cols-[18rem_minmax(0,1fr)] @6xl:grid-cols-[21rem_minmax(0,1fr)]">
      <div className="grid grid-cols-1 content-start gap-4 border-b p-5 @2xl:p-7 @4xl:border-r @4xl:border-b-0">
        <div className="grid grid-cols-1 gap-3">
          <div className="flex items-center gap-2.5"><Avatar name={host} className="size-9 text-sm" /><span className="text-muted-foreground text-sm font-medium">{host}</span></div>
          <p className="text-2xl leading-tight font-semibold tracking-tight">{event}</p>
        </div>
        <div className={cn('text-muted-foreground grid gap-2 text-sm', chosen && '@max-4xl:hidden')}>
          <Fact icon={Clock}>{minutes} minutes</Fact>
          <Fact icon={PLACES[place].icon}>{PLACES[place].label} ({PLACES[place].sends} sent when you book)</Fact>
          {price && <Fact icon={CreditCard}>{price}, paid when you book. Full refund if you cancel 24 hours or more before.</Fact>}
        </div>
        <p className={cn('text-sm @max-md:hidden', chosen && '@max-4xl:hidden')}>{example.about}</p>
        {chosen && end && !guest && (
          <div className="text-muted-foreground animate-in fade-in grid gap-1.5 text-sm duration-150 @4xl:border-t @4xl:pt-4">
            <span className="text-foreground flex items-start gap-2.5 font-medium">
              <CalendarDays aria-hidden="true" className="text-primary mt-0.5 size-4 shrink-0" />
              <span>{new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'long', month: 'long', day: 'numeric' }).format(chosen)}<br />{timeRange(chosen, end, tz)}</span>
            </span>
            <span className="flex items-center gap-2.5"><Globe aria-hidden="true" className="size-4 shrink-0" /> {guestZoneLabel(tz)}</span>
          </div>
        )}
      </div>
      <div ref={panel} tabIndex={-1} className="scroll-mt-20 p-5 outline-none @2xl:p-7">
        {guest && chosen && end ? (
          <div className="animate-in fade-in mx-auto grid max-w-md gap-6 text-sm duration-150" role="status">
            <StatusHeader as="h2" icon={CircleCheck} tone="success" title="You’re booked">{event} with {host}. This is a demo, so nothing was really booked and nobody was emailed{price && ' or charged'}.</StatusHeader>
            <Details>
              <WhenRow start={chosen} end={end} timeZone={tz} zone={guestZoneLabel(tz)} />
              {place === 'google_meet'
                ? <DetailRow icon={Video} label="Join with Google Meet"><span className="text-primary font-medium break-all">meet.google.com/abc-defg-hij</span></DetailRow>
                : <DetailRow icon={MapPin} label="In person"><span className="font-medium">Harbor Gym, 24 Mill Street</span></DetailRow>}
              {price && <DetailRow icon={CreditCard}><p className="text-muted-foreground">{guest.name} pays the {price} by card before this, straight to your own Stripe account.</p></DetailRow>}
              <DetailRow icon={CalendarPlus}><p className="text-muted-foreground">On your own page, it goes on both your calendars, and {guest.name} gets an email with a link to reschedule or cancel.</p></DetailRow>
            </Details>
            <div className="flex flex-wrap justify-center gap-2">
              <Button asChild><Link href="/sign-up">Get your free link</Link></Button>
              <Button type="button" variant="ghost" onClick={() => goTo(() => { setGuest(null); setChosen(null) })}>Try it again</Button>
            </div>
          </div>
        ) : chosen ? (
          <form onSubmit={book} noValidate className="animate-in fade-in grid max-w-lg gap-5 duration-150">
            <div className="-ml-2.5 flex items-center gap-1">
              <Button type="button" variant="ghost" size="icon" aria-label="Back to the times" onClick={() => goTo(() => { setChosen(null); setErrors({}) })}><ArrowLeft /></Button>
              <h2 className="text-lg font-semibold tracking-tight">Enter details</h2>
            </div>
            <TextField id="demo-name" label="Your name" autoComplete="off" maxLength={120} defaultValue="Sam Rivera" error={errors.name} />
            <TextField id="demo-email" label="Email" type="email" autoComplete="off" maxLength={200} defaultValue="sam.rivera@example.com" error={errors.email} hint="Guests get their confirmation here. In this demo, nothing is sent." />
            <Field id="demo-notes" label={example.question} optional><Textarea id="demo-notes" name="demo-notes" rows={3} maxLength={2000} /></Field>
            <Button type="submit" size="lg" className="sm:justify-self-start">{price ? `Continue to pay ${price}` : 'Confirm booking'}</Button>
          </form>
        ) : (
          <div className="grid grid-cols-1 gap-5">
            <h2 className="text-lg font-semibold tracking-tight">Select a date & time</h2>
            <div className="grid gap-6 @2xl:grid-cols-[minmax(0,1fr)_11rem] @2xl:gap-8 @6xl:grid-cols-[minmax(0,1fr)_14rem]">
              <div className="grid grid-cols-1 content-start gap-4">
                <div className="mx-auto w-full max-w-md text-center text-sm">
                  <div className="flex h-9 items-center justify-between px-3">
                    <button type="button" aria-label="Previous month" disabled={page === 0} onClick={() => turn(-1)} className={cn(arrow, 'disabled:text-muted-foreground/50')}><ChevronLeft className="size-4" /></button>
                    <span aria-live="polite" className="font-medium">{title}</span>
                    <button type="button" aria-label="Next month" disabled={page === MONTHS - 1} onClick={() => turn(1)} className={cn(arrow, 'disabled:text-muted-foreground/50')}><ChevronRight className="size-4" /></button>
                  </div>
                  <div role="grid" aria-label={title} className="mt-3 grid gap-y-1.5">
                    <div role="row" className="grid grid-cols-7">
                      {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => <span key={d} role="columnheader" className="text-muted-foreground text-xs font-medium">{d}</span>)}
                    </div>
                    {weeks.map((week, i) => (
                      <div key={i} role="row" className="grid grid-cols-7">
                        {week.map((d, j) => {
                          const size = 'flex size-[min(2.75rem,calc((100cqw-2.5rem)/7.4))] items-center justify-center rounded-full'
                          const picked = d !== null && keyOf(d) === day
                          return (
                            <span key={j} role="gridcell" aria-selected={picked || undefined} className="flex justify-center">
                              {d && (days.has(keyOf(d)) ? (
                                <button
                                  type="button"
                                  data-day={d}
                                  tabIndex={d === stop ? 0 : -1}
                                  aria-label={month.format(d, { weekday: 'long', month: 'long', day: 'numeric' })}
                                  onKeyDown={(event) => onArrow(event, d)}
                                  onClick={() => {
                                    setDay(keyOf(d))
                                    // On phones the times are under the month and can be off the screen.
                                    requestAnimationFrame(() => bringIntoView(timesRef.current))
                                  }}
                                  className={cn(size, 'focus-ring font-semibold transition-colors', picked ? 'bg-primary text-primary-foreground' : 'bg-accent text-accent-foreground hover:bg-primary/15')}
                                >{d}</button>
                              ) : <span className={cn(size, 'text-muted-foreground opacity-50')}>{d}</span>)}
                            </span>
                          )
                        })}
                      </div>
                    ))}
                  </div>
                </div>
                <div className="grid gap-1.5 text-sm @max-2xl:hidden">
                  <label htmlFor="demo-zone" className="font-medium">Time zone</label>
                  {/* The browser's own menu, under a field that looks like ours. */}
                  <span className="border-input has-focus-visible:border-ring has-focus-visible:ring-ring/30 hover:bg-muted/50 relative flex h-9 items-center gap-2 rounded-md border px-3 shadow-xs transition-[color,background-color,box-shadow] has-focus-visible:ring-[3px]">
                    <Globe aria-hidden="true" className="text-muted-foreground size-4" /> {guestZoneLabel(tz)} <span className="text-muted-foreground">({nowIn(tz)})</span><ChevronDown aria-hidden="true" className="text-muted-foreground ml-auto size-4" />
                    <select id="demo-zone" value={tz} onChange={(event) => setZone(event.target.value)} className="absolute inset-0 cursor-pointer opacity-0">
                      {[...(zones.some((z) => z.value === home) ? [] : [{ value: home, label: guestZoneLabel(home) }]), ...zones].map((z) => <option key={z.value} value={z.value}>{z.label} ({nowIn(z.value)})</option>)}
                    </select>
                  </span>
                </div>
              </div>
              <div ref={timesRef} aria-live="polite" className="group/times grid scroll-mt-20 grid-cols-1 content-start gap-3">
                {times.length ? (
                  <>
                    <p className="flex items-center text-sm font-medium @2xl:min-h-11">{new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'long', month: 'long', day: 'numeric' }).format(times[0])}</p>
                    <div className="grid grid-cols-3 gap-2 @2xl:grid-cols-1">
                      {times.map((start, i) => (
                        <button key={clock(start, tz)} type="button" onClick={() => goTo(() => setChosen(start))} className="border-primary/35 text-primary hover:border-primary hover:bg-primary hover:text-primary-foreground focus-ring relative flex h-11 items-center justify-center rounded-md border text-sm font-semibold transition-colors">
                          {clock(start, tz)}
                          {hint && i === 1 && (
                            // Out of the way once their own pointer is here.
                            <span aria-hidden="true" className="pointer-events-none absolute inset-0 transition-opacity [@media(hover:hover)]:group-hover/times:opacity-0">
                              <span className="demo-tap-ring border-primary absolute inset-0 rounded-md border-2" />
                              <Pointer className="demo-tap-hand text-foreground fill-background absolute top-[64%] left-[70%] size-8 drop-shadow-md" strokeWidth={1.75} />
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  </>
                ) : <p className="text-muted-foreground flex items-center text-sm @2xl:min-h-11">Choose a day to see its times.</p>}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
