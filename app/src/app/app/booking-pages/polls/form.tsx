'use client'

import { useActionState, useEffect, useMemo, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { bringIntoView } from '@/components/booking/bring-into-view'
import { SlotPicker } from '@/components/booking/slot-picker'
import { SlotsLoading } from '@/components/booking/time-grid'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Choice } from '@/components/ui/choice'
import { Field, FieldError, Hint, TextField } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { MAX_POLL_TIMES } from '@/lib/booking/poll-votes'
import { LOCATION_TYPES } from '@/lib/booking/schemas'
import { makesOwnLink } from '@/lib/booking/meeting'
import { timeZoneLabel } from '@/lib/time-zones'
import { loadFreeTimes, type FreeTimes, type PollState } from './actions'

export interface PollDefaults { title: string; minutes: number; description: string; locationType: string; locationDetail: string; host: string; times: string[] }

/** What a poll is for and the times to choose between (D-170). `zone` is where whoever fills it in is. */
export function PollForm({ action, defaults, hosts, offered, zone, editing = false, answers = 0 }: { action: (prev: PollState, formData: FormData) => Promise<PollState>; defaults: PollDefaults; /** Who could host it, for someone who can choose. */ hosts: { id: string; name: string }[]; /** Zoom and Google Meet, where they can be used. */ offered: { zoom: boolean; meet: boolean }; zone: string; editing?: boolean; /** How many people have answered. */ answers?: number }) {
  const [state, formAction, pending] = useActionState<PollState, FormData>(action, {})
  const e = state.errors ?? {}
  const [title, setTitle] = useState(defaults.title)
  const [minutes, setMinutes] = useState(String(defaults.minutes))
  const [description, setDescription] = useState(defaults.description)
  const [type, setType] = useState(defaults.locationType)
  const [details, setDetails] = useState<Record<string, string>>({ [defaults.locationType]: defaults.locationDetail })
  const [host, setHost] = useState(defaults.host)
  const [times, setTimes] = useState(defaults.times)
  const [day, setDay] = useState<string | null>(null)
  const [any, setAny] = useState(false)
  const [free, setFree] = useState<FreeTimes | null>(null)
  const [failed, setFailed] = useState(false)
  const form = useRef<HTMLFormElement>(null)

  // Free times depend on how long it is and who hosts it.
  const length = Number(minutes)
  const valid = Number.isInteger(length) && length >= 5 && length <= 480
  useEffect(() => {
    if (!valid) return
    let current = true
    setFree(null)
    setFailed(false)
    const wait = setTimeout(async () => {
      try {
        const found = await loadFreeTimes(length, host)
        if (current) found ? setFree(found) : setFailed(true)
      } catch {
        if (current) setFailed(true)
      }
    }, 300)
    return () => { current = false; clearTimeout(wait) }
  }, [length, valid, host])
  useEffect(() => {
    if (state.errors || state.message) bringIntoView(form.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-slot="field-error"], [role="alert"]') ?? null)
  }, [state])

  const outside = useMemo(() => new Set(free?.outside), [free])
  const starts = useMemo(() => free?.starts.filter((s) => any || !outside.has(s)) ?? [], [free, any, outside])
  const open = useMemo(() => new Set(free?.starts), [free])
  const picked = useMemo(() => new Set(times), [times])
  const full = times.length >= MAX_POLL_TIMES
  const toggle = (start: string) => setTimes((all) => (all.includes(start) ? all.filter((t) => t !== start) : all.length < MAX_POLL_TIMES ? [...all, start].sort() : all))
  const moment = new Intl.DateTimeFormat('en-US', { timeZone: zone, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
  const mine = hosts.length < 2

  return (
    <form ref={form} action={formAction} className="grid grid-cols-1 gap-5" noValidate>
      <Card>
        <CardContent className="@container grid grid-cols-1 gap-5">
          <div className="grid grid-cols-1 gap-5 @xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <TextField id="title" label="Name" value={title} onChange={(ev) => setTitle(ev.target.value)} placeholder="Project kickoff" maxLength={80} error={e.title} autoFocus={!editing} />
            <TextField id="durationMinutes" label="Length" type="number" min={5} max={480} step={5} after="minutes" value={minutes} onChange={(ev) => setMinutes(ev.target.value)} error={e.durationMinutes} />
          </div>
          <div className="grid grid-cols-1 gap-5 @xl:grid-cols-2">
            <Field id="locationType" label="Where" error={e.locationType} hint={makesOwnLink(type) ? 'The link is made when you book a time, and sent with the confirmation.' : undefined}>
              <NativeSelect id="locationType" name="locationType" value={type} onChange={(ev) => setType(ev.target.value)}>
                {LOCATION_TYPES.filter((l) => l.value !== 'phone' && (l.value === defaults.locationType || (l.value === 'zoom' ? offered.zoom : l.value === 'google_meet' ? offered.meet : true))).map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
              </NativeSelect>
            </Field>
            {!makesOwnLink(type) && (
              <Field id="locationDetail" label={type === 'in_person' ? 'Address' : 'Meeting link'} optional error={e.locationDetail} hint="People see it once a time is booked.">
                <Input id="locationDetail" name="locationDetail" value={details[type] ?? ''} onChange={(ev) => setDetails((all) => ({ ...all, [type]: ev.target.value }))} placeholder={type === 'in_person' ? '12 Main Street' : 'https://'} aria-invalid={!!e.locationDetail || undefined} />
              </Field>
            )}
          </div>
          <Field id="description" label="Description" optional error={e.description}>
            <Textarea id="description" name="description" value={description} onChange={(ev) => setDescription(ev.target.value)} rows={2} maxLength={1000} placeholder="What it’s for." />
          </Field>
          {!mine && (
            <Field id="host" label="Who hosts" error={e.host} className="sm:max-w-72">
              <NativeSelect id="host" name="host" value={host} onChange={(ev) => setHost(ev.target.value)}>
                {!hosts.some((h) => h.id === host) && <option value={host}>Choose someone</option>}
                {hosts.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
              </NativeSelect>
            </Field>
          )}
          {mine && hosts.length === 1 && <input type="hidden" name="host" value={hosts[0].id} />}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="grid grid-cols-1 gap-5">
          <input type="hidden" name="times" value={JSON.stringify(times)} />
          <div className="grid gap-0.5">
            <h2 className="font-semibold">Times to choose from</h2>
            <p role="status" className="text-muted-foreground text-sm">{full ? `That’s ${MAX_POLL_TIMES}, the most for one poll.` : times.length ? `${times.length} picked` : 'Choose a day, then every time you could do.'}</p>
          </div>
          {!valid ? <Hint className="text-sm">Fill in the length to see your free times.</Hint>
            : failed ? <Alert variant="warning"><AlertDescription>The free times didn’t load. Refresh the page to try again.</AlertDescription></Alert>
            : !free ? <SlotsLoading />
            : free.unavailable ? <Alert variant="warning"><AlertDescription>Google Calendar can’t be checked right now, so we can’t show times. Please try again in a few minutes.</AlertDescription></Alert>
            : <SlotPicker starts={starts} outside={any ? outside : undefined} tz={zone} day={day} onDay={setDay} onPick={toggle} picked={picked} empty={any ? 'Nothing is free in the next 60 days.' : 'Nothing is free in the usual hours.'}
                under={<div className="grid justify-items-start gap-2"><Choice checked={any} onChange={(ev) => setAny(ev.target.checked)}>Show times outside the usual hours</Choice><p className="text-muted-foreground text-xs">Times are in {timeZoneLabel(zone)}. Everyone sees them in their own.</p></div>} />}
          {times.length > 0 && (
            <ul aria-label="Picked times" className="flex flex-wrap gap-2 border-t pt-4">
              {times.map((t) => {
                const gone = free && !free.unavailable && !open.has(t)
                return (
                  <li key={t} className="bg-muted/60 flex items-center gap-1 rounded-md border py-0.5 pr-0.5 pl-2.5 text-sm">
                    <span className={gone ? 'text-muted-foreground line-through' : undefined}>{moment.format(new Date(t))}</span>{gone && <span className="text-muted-foreground text-xs">not free now</span>}
                    <Button type="button" variant="ghost" size="icon-sm" className="text-muted-foreground size-7" aria-label={`Take out ${moment.format(new Date(t))}`} onClick={() => toggle(t)}><X /></Button>
                  </li>
                )
              })}
            </ul>
          )}
          {e.times && <FieldError>{e.times}</FieldError>}
          {editing && answers > 0 && <Hint>People have answered already. They aren’t told about times you add, and answers for ones you take out are dropped.</Hint>}
        </CardContent>
      </Card>

      <div className="from-background sticky bottom-14 z-10 -mb-3 bg-linear-to-t from-60% to-transparent pb-3 md:bottom-0">
        <div className="bg-card grid gap-3 rounded-xl border p-3 pl-4 shadow-lg shadow-black/8 sm:pl-5 dark:shadow-black/40">
          {state.message && <Alert variant="destructive" className="-ml-2"><AlertDescription>{state.message}</AlertDescription></Alert>}
          <div className="flex items-center justify-between gap-4">
            <p className="text-sm">{editing ? 'Its link stays the same' : 'You’ll get a link to send'}</p>
            <Button type="submit" disabled={pending}>{pending ? 'Saving…' : editing ? 'Save changes' : 'Create poll'}</Button>
          </div>
        </div>
      </div>
    </form>
  )
}
