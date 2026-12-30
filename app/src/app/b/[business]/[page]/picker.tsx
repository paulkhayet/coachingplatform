'use client'

import { useActionState, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowLeft, CalendarDays, CircleCheck, Clock, CreditCard, ExternalLink, Globe, Plus, Users } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Choice } from '@/components/ui/choice'
import { Field, FieldError, Optional, TextField } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { siteOf } from '@/lib/booking/after-booking'
import { CancelPolicy } from '@/components/booking/cancel-policy'
import { BookedDetails, RequestDetails } from '@/components/booking/booked-details'
import { measureBooking } from '@/components/booking/measure-visit'
import { bringIntoView } from '@/components/booking/bring-into-view'
import { countVisit } from '@/components/booking/count-visit'
import { GuestFrame, StatusHeader } from '@/components/booking/guest-frame'
import { SlotPicker } from '@/components/booking/slot-picker'
import { SlotsLoading, useGuestTimezone } from '@/components/booking/time-grid'
import { MAX_OTHERS } from '@/lib/booking/others'
import type { Prefill } from '@/lib/booking/prefill'
import { timeRange } from '@/lib/booking/when'
import { CHECK_SPAM } from '@/lib/site'
import { guestZoneLabel, timeZoneLabel, US_TIME_ZONES, WORLD_ZONES } from '@/lib/time-zones'
import { cn } from '@/lib/utils'
import type { BookingQuestion } from '@/db/schema'
import type { GuestBookingState } from './actions'

// The public booking flow (Calendly-style): the call's details stay on the left; on the right a month
// calendar (days with open times highlighted) and a time zone picker, then that day's times beside it,
// then the guest's details form in place of the calendar once a time is chosen.

function TimeZonePicker({ value, onChange, detected }: { value: string; onChange: (tz: string) => void; detected: string }) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(t)
  }, [])
  const clock = (tz: string) => new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(now).toLowerCase().replace(/\s/, '')
  const known = [...US_TIME_ZONES, ...WORLD_ZONES].some((z) => z.value === detected)
  const option = (z: { value: string; label: string }) => (
    <SelectItem key={z.value} value={z.value}>{z.label} <span className="text-muted-foreground">({clock(z.value)})</span></SelectItem>
  )
  return (
    <Select value={value} onValueChange={onChange}>
      {/* Right for nearly everyone already, so it's a quiet line and not a field. */}
      <SelectTrigger aria-label="Time zone" className="hover:bg-muted mx-auto w-auto max-w-full gap-2 border-transparent bg-transparent px-3 shadow-none dark:bg-transparent">
        <Globe className="size-4" />
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {!known && (
          <SelectGroup>
            <SelectLabel>Your time zone</SelectLabel>
            {option({ value: detected, label: timeZoneLabel(detected) })}
          </SelectGroup>
        )}
        <SelectGroup>
          <SelectLabel>United States</SelectLabel>
          {US_TIME_ZONES.map(option)}
        </SelectGroup>
        <SelectGroup>
          <SelectLabel>Rest of the world</SelectLabel>
          {WORLD_ZONES.map(option)}
        </SelectGroup>
      </SelectContent>
    </Select>
  )
}

/** One length guests can book, with its open times. */
export interface LengthChoice {
  minutes: number
  priceLabel?: string
  starts: string[]
  /** Where guests choose who they meet (D-150): for each person, a 1 or a 0 for each start, for whether they're free. */
  free?: string[]
}

/** Someone guests can choose to meet (D-150). */
export interface PersonChoice {
  /** What stands for them in a link. */
  key: string
  name: string
  photo: string | null
  /** The facts, when it's with them. */
  facts: React.ReactNode
  askPhone: boolean
}

export function BookingFlow({ info, facts, description, people, person, lengths, left, questions, askNotes, askOthers, askPhone, asks = false, prefill, client, policy, notice, embedded, visit, action }: {
  /** Who it's with and what it's called. */
  info: React.ReactNode
  /** The rest of what there is to know. Phones leave it and the description out once a time is chosen. */
  facts: React.ReactNode
  description: React.ReactNode
  /** Who guests can choose from. Without it, it's with whoever's free. */
  people?: PersonChoice[]
  /** Who the link asked for. */
  person?: string
  /** Usually one. With several, the guest chooses first (D-100). */
  lengths: LengthChoice[]
  /** For a group event (D-102), how many places each start time has left. */
  left?: Record<string, number>
  questions: BookingQuestion[]
  askNotes: boolean
  /** Guests can bring other people (D-101). */
  askOthers: boolean
  /** Maybe, when only some of the people they could meet would call them. */
  askPhone: false | 'yes' | 'maybe'
  /** The host says yes first (D-105), so guests send a request and pay nothing yet. */
  asks?: boolean
  /** The guest's details, if the link had them (D-107). */
  prefill: Prefill
  /** Who it's for, when they came with a client link (D-137): they aren't asked, and can't change it. */
  client?: { name: string; phone?: string }
  /** The host's cancellation policy (D-161). It's in the description too. */
  policy?: string
  /** Shown above the calendar, e.g. "payment wasn't completed". */
  notice?: React.ReactNode
  embedded: boolean
  /** Which page to count this on when they choose a time (D-146). */
  visit?: { business: string; page: string }
  action: (prev: GuestBookingState, fd: FormData) => Promise<GuestBookingState>
}) {
  const router = useRouter()
  const [state, formAction, pending] = useActionState<GuestBookingState, FormData>(action, {})
  const detected = useGuestTimezone()
  const [chosenZone, setChosenZone] = useState<string | null>(null)
  const tz = chosenZone ?? detected
  const [minutes, setMinutes] = useState(lengths[0].minutes)
  const { starts: all, free, priceLabel, minutes: durationMinutes } = lengths.find((l) => l.minutes === minutes) ?? lengths[0]
  const [who, setWho] = useState(person)
  // Someone who can't be chosen any more isn't there after a refresh.
  const chosenPerson = people?.find((p) => p.key === who)
  const theirs = chosenPerson && free?.[people!.indexOf(chosenPerson)]
  const starts = useMemo(() => (theirs ? all.filter((_, i) => theirs[i] === '1') : all), [all, theirs])
  const [day, setDay] = useState<string | null>(null)
  const [chosen, setChosen] = useState<string | null>(null)
  const panel = useRef<HTMLDivElement>(null)

  // On phones the next step replaces the calendar further down the page; bring it into view.
  useEffect(() => {
    if (chosen) bringIntoView(panel.current)
  }, [chosen, state.booked, state.payUrl])

  // The host's own Google Analytics and Meta Pixel (D-164). When it isn't embedded, the next page counts it.
  const booked = state.booked
  useEffect(() => {
    if (booked && visit) measureBooking(booked.id, Boolean(booked.request))
  }, [booked, visit])

  // The host's own page takes over the whole window (D-162). Browsers can refuse that from inside another website, so
  // the confirmation is there meanwhile, with a button that goes to the same place.
  const next = state.booked?.next
  useEffect(() => {
    if (!next) return
    const timer = setTimeout(() => window.open(next, '_top'), 1500)
    return () => clearTimeout(timer)
  }, [next])

  // If the time was taken meanwhile, reload the open times and go back to picking.
  useEffect(() => {
    if (state.taken) {
      setChosen(null)
      router.refresh()
    }
  }, [state, router])

  const start = chosen ? new Date(chosen) : null
  const end = start ? new Date(start.getTime() + durationMinutes * 60_000) : null

  return (
    <GuestFrame boxed={embedded} innerRef={panel} side={
      <>
        {info}
        <div className={cn('grid grid-cols-1 gap-4', start && 'max-md:hidden')}>{chosenPerson?.facts ?? facts}{description}</div>
        {chosenPerson && start && <p className="text-muted-foreground flex items-center gap-2.5 text-sm md:hidden"><Avatar name={chosenPerson.name} src={chosenPerson.photo} className="-ml-1 size-6 text-[10px]" /> With {chosenPerson.name}</p>}
        {start && end && tz && !state.booked && (
          <div className="text-muted-foreground animate-in fade-in grid gap-1.5 text-sm duration-150 md:border-t md:pt-4">
            <span className="text-foreground flex items-start gap-2.5 font-medium">
              <CalendarDays aria-hidden="true" className="text-primary mt-0.5 size-4 shrink-0" />
              <span>{new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'long', month: 'long', day: 'numeric' }).format(start)}<br />{timeRange(start, end, tz)}</span>
            </span>
            <span className="flex items-center gap-2.5"><Globe aria-hidden="true" className="size-4 shrink-0" /> {guestZoneLabel(tz)}</span>
          </div>
        )}
      </>
    }>
      {state.booked?.request ? (
        <div className="mx-auto grid max-w-md gap-6 text-sm" role="status">
          <StatusHeader as="h2" icon={Clock} tone="waiting" title="Request sent">{state.booked.booking.title} with {state.booked.hostName}. We’ve emailed the details to {state.booked.email}. {CHECK_SPAM}</StatusHeader>
          <RequestDetails {...state.booked} request={state.booked.request} embedded />
        </div>
      ) : state.booked ? (
        <div className="mx-auto grid max-w-md gap-6 text-sm" role="status">
          <StatusHeader as="h2" icon={CircleCheck} tone="success" title="You’re booked">{state.booked.booking.title} with {state.booked.hostName}. A confirmation is on its way to {state.booked.email}. {CHECK_SPAM}</StatusHeader>
          {state.booked.next && <Button asChild size="lg" className="justify-self-center"><a href={state.booked.next} target="_blank" rel="noopener">Continue to {siteOf(state.booked.next)} <ExternalLink /></a></Button>}
          <BookedDetails {...state.booked} embedded />
        </div>
      ) : state.payUrl ? (
        <div className="mx-auto grid max-w-md gap-6 text-sm" role="status">
          <StatusHeader as="h2" icon={CreditCard} tone="waiting" title="One step left">We’re holding {left ? 'your place' : 'this time'} for 30 minutes. You’re booked once you’ve paid, and we’ll email you a confirmation. Payment opens in a new tab.</StatusHeader>
          <Button asChild size="lg" className="justify-self-center"><a href={state.payUrl} target="_blank">Pay {priceLabel} <ExternalLink /></a></Button>
        </div>
      ) : !chosen || !tz ? (
        <div className="grid grid-cols-1 gap-5">
          <h2 className="text-lg font-semibold tracking-tight">Select a date & time</h2>
          {notice}
          {state.message && <Alert variant="destructive"><AlertDescription>{state.message}</AlertDescription></Alert>}
          {people && <PersonPicker people={people} value={chosenPerson?.key} onChange={setWho} />}
          {lengths.length > 1 && <LengthPicker lengths={lengths} value={durationMinutes} onChange={setMinutes} />}
          {tz ? (
            <SlotPicker
              starts={starts}
              tz={tz}
              day={day}
              onDay={setDay}
              onPick={(start) => { setChosen(start); if (visit) countVisit(visit.business, visit.page, true) }}
              left={left}
              empty={chosenPerson ? `${chosenPerson.name} has no open times${lengths.length > 1 ? ' for this length' : ' right now'}. Try someone else.` : lengths.length > 1 ? 'No open times for this length. Try another.' : undefined}
              under={<TimeZonePicker value={tz} onChange={setChosenZone} detected={detected ?? tz} />}
            />
          ) : <SlotsLoading />}
        </div>
      ) : (
        <DetailsForm
          state={state}
          formAction={formAction}
          pending={pending}
          chosen={chosen}
          minutes={lengths.length > 1 ? durationMinutes : undefined}
          tz={tz}
          questions={questions}
          askNotes={askNotes}
          askOthers={askOthers}
          askPhone={chosenPerson ? chosenPerson.askPhone && 'yes' : askPhone}
          person={chosenPerson?.key}
          asks={asks}
          prefill={prefill}
          client={client}
          priceLabel={priceLabel}
          policy={policy}
          onBack={() => setChosen(null)}
        />
      )}
    </GuestFrame>
  )
}

/** Everyone they could meet (D-150). Whoever's free comes first, because it has the most times. */
function PersonPicker({ people, value, onChange }: { people: PersonChoice[]; value: string | undefined; onChange: (key: string | undefined) => void }) {
  const card = (key: string | undefined, name: string, picture: React.ReactNode) => (
    <label key={key ?? ''} className="has-checked:border-primary has-checked:bg-accent has-checked:text-accent-foreground has-focus-visible:outline-ring has-focus-visible:outline-2 has-focus-visible:outline-offset-2 hover:not-has-checked:bg-muted border-input flex min-h-12 min-w-0 cursor-pointer items-center gap-2.5 rounded-md border py-1.5 pr-3.5 pl-2 text-sm transition-colors">
      <input type="radio" name="person-choice" value={key ?? ''} checked={value === key} onChange={() => onChange(key)} className="sr-only" />
      {picture}
      <span className="min-w-0 leading-snug font-medium break-words">{name}</span>
    </label>
  )
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-sm font-medium">Who would you like to meet?</legend>
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        {card(undefined, 'Anyone free', <span aria-hidden="true" className="bg-muted text-muted-foreground grid size-8 shrink-0 place-items-center rounded-full"><Users className="size-4" /></span>)}
        {people.map((p) => card(p.key, p.name, <Avatar name={p.name} src={p.photo} />))}
      </div>
    </fieldset>
  )
}

/** One row of choices, as wide as the calendar under it. */
function LengthPicker({ lengths, value, onChange }: { lengths: LengthChoice[]; value: number; onChange: (minutes: number) => void }) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">How long do you need?</legend>
      <div className={cn('grid gap-2 sm:flex sm:flex-wrap', lengths.length === 2 || lengths.length === 4 ? 'grid-cols-2' : 'grid-cols-3')}>
        {lengths.map((l) => (
          <label key={l.minutes} className="has-checked:border-primary has-checked:bg-accent has-checked:text-accent-foreground has-focus-visible:outline-ring has-focus-visible:outline-2 has-focus-visible:outline-offset-2 hover:not-has-checked:bg-muted border-input flex min-h-11 cursor-pointer flex-col items-center justify-center rounded-md border px-3 py-1.5 text-sm transition-colors sm:px-5">
            <input type="radio" name="length-choice" value={l.minutes} checked={l.minutes === value} onChange={() => onChange(l.minutes)} className="sr-only" />
            <span className="font-semibold whitespace-nowrap">{l.minutes} min<span className="max-sm:sr-only">utes</span></span>
            {l.priceLabel && <span className="text-muted-foreground text-xs">{l.priceLabel}</span>}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

/** Most people start by typing their name. Someone with a client link has nothing to type, so they start from the heading. */
const focusOn = (el: HTMLElement | null) => el?.focus({ preventScroll: true })

function DetailsForm({ state, formAction, pending, chosen, minutes, person, tz, questions, askNotes, askOthers, askPhone, asks, prefill, client, priceLabel, policy, onBack }: {
  state: GuestBookingState
  formAction: (fd: FormData) => void
  pending: boolean
  chosen: string
  /** The length they chose, when there was a choice. */
  minutes?: number
  /** Who they chose to meet, if they did. */
  person?: string
  tz: string
  questions: BookingQuestion[]
  askNotes: boolean
  /** Guests can bring other people (D-101). */
  askOthers: boolean
  askPhone: false | 'yes' | 'maybe'
  asks: boolean
  prefill: Prefill
  client?: { name: string; phone?: string }
  priceLabel?: string
  policy?: string
  onBack: () => void
}) {
  const e = state.errors ?? {}
  const [bringing, setBringing] = useState(Boolean(state.values?.others))
  const val = (k: string) => {
    const x = state.values?.[k]
    return typeof x === 'string' ? x : ''
  }
  const picked = (k: string, option: string) => {
    const x = state.values?.[k]
    return Array.isArray(x) ? x.includes(option) : false
  }
  // After a mistake, go to the first field that needs another look.
  const form = useRef<HTMLFormElement>(null)
  useEffect(() => {
    if (state.errors) form.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid] input')?.focus()
  }, [state])
  return (
    <form ref={form} action={formAction} className="animate-in fade-in grid max-w-lg gap-5 duration-150" noValidate>
      <div className="-ml-2.5 flex items-center gap-1">
        <Button type="button" variant="ghost" size="icon" aria-label="Back to the times" onClick={onBack}><ArrowLeft /></Button>
        <h2 ref={client && focusOn} tabIndex={client && -1} className="text-lg font-semibold tracking-tight outline-none">{client ? 'Confirm your booking' : 'Enter details'}</h2>
      </div>
      {state.message && <Alert variant="destructive"><AlertDescription>{state.message}</AlertDescription></Alert>}
      <input type="hidden" name="start" value={chosen} />
      {minutes !== undefined && <input type="hidden" name="minutes" value={minutes} />}
      {person && <input type="hidden" name="with" value={person} />}
      <input type="hidden" name="timezone" value={tz} />
      {/* Hidden from people; bots that fill every field are rejected. */}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
      {client ? <p className="text-sm break-words">You’re booking as <span className="font-medium">{client.name}</span>. The confirmation goes to the email address your link was made for.</p> : <>
        <TextField id="name" label="Your name" autoComplete="name" defaultValue={state.values ? val('name') : prefill.name} error={e.name} autoFocus />
        <TextField id="email" label="Email" type="email" autoComplete="email" defaultValue={state.values ? val('email') : prefill.email} error={e.email} hint={asks ? 'We’ll email you here when the host answers.' : 'Your confirmation and calendar invitation go here.'} />
      </>}
      {askOthers && (bringing ? (
        <Field id="others" label="Who else is coming?" optional error={e.others} hint={<>Up to {MAX_OTHERS} email addresses. We’ll send them the invitation{asks ? ' once the host accepts,' : ''} and any changes.</>}>
          <Textarea id="others" name="others" rows={2} maxLength={600} autoCapitalize="none" spellCheck={false} placeholder="sam@example.com, alex@example.com" defaultValue={val('others')} aria-invalid={e.others ? true : undefined} aria-describedby="others-note" />
        </Field>
      ) : (
        <Button type="button" variant="ghost" size="sm" className="text-primary -mt-2 -ml-2.5 justify-self-start" onClick={() => setBringing(true)}><Plus aria-hidden="true" /> Bring others</Button>
      ))}
      {askPhone && <TextField id="phone" label="Phone number" type="tel" autoComplete="tel" maxLength={40} defaultValue={state.values ? val('phone') : client?.phone} error={e.phone} hint={`${askPhone === 'maybe' ? 'Whoever you meet may call you.' : 'For the call.'} Add your country code if you’re in another country.`} />}
      {questions.map((q) => {
        const field = `q_${q.id}`
        const wrong = { 'aria-invalid': e[field] ? true : undefined, 'aria-describedby': e[field] ? `${field}-note` : undefined }
        if (q.type === 'short' || q.type === 'paragraph') {
          const typed = (state.values?.[field] as string[] | undefined)?.[0] ?? ''
          return (
            <Field key={q.id} id={field} label={q.label} optional={!q.required} error={e[field]}>
              {q.type === 'short'
                ? <Input id={field} name={field} maxLength={200} defaultValue={typed} {...wrong} />
                : <Textarea id={field} name={field} rows={3} maxLength={2000} defaultValue={typed} {...wrong} />}
            </Field>
          )
        }
        return (
          <fieldset key={q.id} data-invalid={e[field] ? '' : undefined} aria-describedby={wrong['aria-describedby']}>
            <legend className="mb-1.5 text-sm leading-snug font-medium">{q.label}{!q.required && <> <Optional /></>}</legend>
            <div className="grid">
              {q.options.map((o) => (
                <Choice key={o} type={q.type === 'single' ? 'radio' : 'checkbox'} name={field} value={o} defaultChecked={picked(field, o)} className="py-1.5 md:py-1">{o}</Choice>
              ))}
            </div>
            {e[field] && <FieldError id={`${field}-note`} className="mt-1">{e[field]}</FieldError>}
          </fieldset>
        )
      })}
      {askNotes && (
        <Field id="notes" label="Anything else you’d like to share?" optional>
          <Textarea id="notes" name="notes" rows={3} maxLength={2000} defaultValue={val('notes')} />
        </Field>
      )}
      <div className="grid grid-cols-1 gap-3">
        {/* On a phone, what's beside the calendar is out of sight by now. */}
        {policy && <CancelPolicy className="md:hidden">{policy}</CancelPolicy>}
        {asks && <p className="text-muted-foreground text-sm">The host confirms each booking.{priceLabel ? ` You’ll only pay the ${priceLabel} if they accept.` : ''}</p>}
        <Button type="submit" size="lg" className="sm:justify-self-start" disabled={pending}>
          {asks ? (pending ? 'Sending…' : 'Send request') : pending ? (priceLabel ? 'Opening payment…' : 'Booking…') : priceLabel ? `Continue to pay ${priceLabel}` : 'Confirm booking'}
        </Button>
      </div>
    </form>
  )
}
