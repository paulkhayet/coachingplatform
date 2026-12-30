'use client'

import { useActionState, useEffect, useMemo, useRef, useState } from 'react'
import { CircleCheck } from 'lucide-react'
import { bringIntoView } from '@/components/booking/bring-into-view'
import { StatusHeader } from '@/components/booking/guest-frame'
import { SlotsLoading, useGuestTimezone } from '@/components/booking/time-grid'
import { TimeZonePicker } from '@/components/booking/time-zone-picker'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Checkbox, Choice } from '@/components/ui/choice'
import { FieldError, TextField } from '@/components/ui/field'
import { groupByDay } from '@/lib/booking/schemas'
import { timeRange } from '@/lib/booking/when'
import type { VoteState } from './actions'

/** The times to choose between, and who's answering (D-170). `mine` is what this browser said before. */
export function VoteForm({ action, minutes, times, mine, business, full }: { action: (prev: VoteState, formData: FormData) => Promise<VoteState>; minutes: number; times: { start: string; /** How many others can make it. */ others: number }[]; mine?: { name: string; email: string; times: string[] }; business: string; full: boolean }) {
  const [state, formAction, pending] = useActionState<VoteState, FormData>(action, {})
  const e = state.errors ?? {}
  const detected = useGuestTimezone()
  const [zone, setZone] = useState<string | null>(null)
  const tz = zone ?? detected
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set(mine?.times))
  const [none, setNone] = useState(mine?.times.length === 0)
  const [name, setName] = useState(mine?.name ?? '')
  const [email, setEmail] = useState(mine?.email ?? '')
  const [changing, setChanging] = useState(!mine)
  const form = useRef<HTMLFormElement>(null)
  const top = useRef<HTMLDivElement>(null)
  const days = useMemo(() => (tz ? [...groupByDay(times.map((t) => t.start), tz)] : []), [times, tz])
  const others = new Map(times.map((t) => [t.start, t.others]))

  useEffect(() => {
    if (state.saved) {
      setChanging(false)
      bringIntoView(top.current)
    } else if (state.errors) form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }, [state])

  /** Goes back to what they'd said. */
  const keep = () => {
    if (!mine) return
    setPicked(new Set(mine.times))
    setNone(mine.times.length === 0)
    setName(mine.name)
    setEmail(mine.email)
    setChanging(false)
  }

  if (!tz) return <SlotsLoading />
  const say = (start: string) => {
    const at = new Date(start)
    return `${new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'long', month: 'long', day: 'numeric' }).format(at)}, ${timeRange(at, new Date(at.getTime() + minutes * 60_000), tz)}`
  }
  if (mine && !changing) {
    const still = times.filter((t) => mine.times.includes(t.start))
    return (
      <div ref={top} role="status" className="mx-auto grid h-full max-w-md content-center gap-6 text-sm">
        <StatusHeader as="h2" icon={CircleCheck} tone="success" title={`Thanks, ${mine.name.split(' ')[0]}`}>{business} has your answer. You’ll get an email once a time is booked.</StatusHeader>
        <div className="grid gap-2 border-y py-5">
          <p className="font-medium">{still.length ? 'You can make' : mine.times.length ? 'The times you picked aren’t open any more. Have another look, in case one of the others works.' : 'You said none of the times work.'}</p>
          {still.length > 0 && <ul className="grid gap-1">{still.map((t) => <li key={t.start}>{say(t.start)}</li>)}</ul>}
        </div>
        <Button type="button" variant="outline" className="justify-self-center" onClick={() => setChanging(true)}>Change my answer</Button>
      </div>
    )
  }
  if (full) return <StatusHeader as="h2" icon={CircleCheck} title="This poll is full">It has as many answers as it can take. Contact {business} if you’d like to come.</StatusHeader>

  const toggle = (start: string) => {
    setNone(false)
    setPicked((all) => new Set(all.has(start) ? [...all].filter((s) => s !== start) : [...all, start]))
  }
  return (
    <form ref={form} action={formAction} className="grid max-w-lg gap-6" noValidate>
      {state.message && <Alert variant="destructive"><AlertDescription>{state.message}</AlertDescription></Alert>}
      <input type="hidden" name="timezone" value={tz} />
      <fieldset aria-describedby={e.time ? 'time-note' : undefined} className="grid min-w-0 gap-4">
        <legend className="float-left text-lg font-semibold tracking-tight">Which times can you make?</legend>
        <div className="-mt-2 -ml-3 justify-self-start"><TimeZonePicker value={tz} onChange={setZone} detected={detected ?? tz} /></div>
        {days.map(([key, starts]) => (
          <div key={key} role="group" aria-labelledby={`day-${key}`} className="grid gap-2">
            <h3 id={`day-${key}`} className="text-sm font-medium">{new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'long', month: 'long', day: 'numeric' }).format(new Date(starts[0]))}</h3>
            {starts.map((s) => {
              const n = others.get(s) ?? 0
              return (
                <label key={s} className="hover:border-primary/60 has-checked:border-primary has-checked:bg-primary/8 has-focus-visible:ring-ring flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3.5 py-2 text-sm transition-colors has-focus-visible:ring-2">
                  <Checkbox name="time" value={s} checked={picked.has(s)} onChange={() => toggle(s)} aria-invalid={!!e.time || undefined} />
                  <span className="flex-1 font-medium">{timeRange(new Date(s), new Date(Date.parse(s) + minutes * 60_000), tz)}</span>
                  {n > 0 && <span className="text-muted-foreground text-xs">{n} {n === 1 ? 'other' : 'others'} can</span>}
                </label>
              )
            })}
          </div>
        ))}
        <Choice name="none" checked={none} onChange={(ev) => { setNone(ev.target.checked); if (ev.target.checked) setPicked(new Set()) }}>None of these work for me</Choice>
        {e.time && <FieldError id="time-note">{e.time}</FieldError>}
      </fieldset>
      <div className="grid gap-5 sm:grid-cols-2">
        <TextField id="name" label="Your name" autoComplete="name" value={name} onChange={(ev) => setName(ev.target.value)} error={e.name} />
        <TextField id="email" label="Email" type="email" autoComplete="email" value={email} onChange={(ev) => setEmail(ev.target.value)} error={e.email} />
      </div>
      {/* Hidden from people; bots that fill every field are rejected. */}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
      <div className="grid grid-cols-1 gap-3">
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="lg" disabled={pending}>{pending ? 'Sending…' : mine ? 'Save my answer' : 'Send my answer'}</Button>
          {mine && <Button type="button" size="lg" variant="ghost" disabled={pending} onClick={keep}>Never mind</Button>}
        </div>
        <p className="text-muted-foreground text-xs">Only {business} sees your name and email. Others see how many people can make each time.</p>
      </div>
    </form>
  )
}
