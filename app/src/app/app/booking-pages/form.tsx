'use client'

import { useActionState, useState } from 'react'
import Link from 'next/link'
import { Plus, Trash2 } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ANSWER_DAYS } from '@/lib/booking/answers'
import { MAX_PLACES, MIN_PLACES } from '@/lib/booking/group'
import { MAX_LENGTHS } from '@/lib/booking/lengths'
import { bookingPath } from '@/lib/booking/links'
import { MAX_OTHERS } from '@/lib/booking/others'
import { makesOwnLink } from '@/lib/booking/meeting'
import { LOCATION_TYPES, pageSlugify } from '@/lib/booking/schemas'
import { MAX_REMINDERS, MAX_REMINDER_NOTE, REMINDER_TIMES, reminderLabel } from '@/lib/booking/reminders'
import { MAX_QUESTIONS, QUESTION_TYPES, newQuestionId } from '@/lib/booking/questions'
import { keepChoices } from '@/lib/forms'
import { PLAN_PATH } from '@/lib/settings-paths'
import type { FieldErrors } from '@/lib/validation'
import type { BookingQuestion, WeeklyWindow } from '@/db/schema'
import { DayRows, useDays } from '../availability/forms'
import type { BookingPageState } from './actions'
import type { PageDefaults } from './defaults'

const selectClass =
  'border-input dark:bg-input/30 focus-visible:border-ring focus-visible:ring-ring/50 h-9 rounded-md border bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px]'

const textareaClass =
  'border-input dark:bg-input/30 focus-visible:border-ring focus-visible:ring-ring/50 rounded-md border bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:ring-[3px]'

const locationHint: Record<string, string> = {
  video_link: 'Your meeting link, or how you’ll send one. Guests see it once they’ve booked.',
  phone: 'Guests give their phone number when they book. Say who calls, e.g. “I’ll call you.”',
  in_person: 'The address. Guests see it once they’ve booked.',
}

function Field({ id, label, error, hint, ...props }: { id: string; label: string; error?: string; hint?: string } & React.ComponentProps<typeof Input>) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} name={id} aria-invalid={!!error} {...props} />
      {error ? <p className="text-destructive text-xs">{error}</p> : hint && <p className="text-muted-foreground text-xs">{hint}</p>}
    </div>
  )
}

type Length = PageDefaults['lengths'][number]

/** The event type's length, or the lengths guests choose from and what each costs (D-100). */
function LengthPicker({ minutes, onMinutes, lengths, onLengths, errors, upgradeTo, group }: { group: boolean; minutes: string; onMinutes: (m: string) => void; lengths: Length[]; onLengths: (l: Length[]) => void; errors: FieldErrors; upgradeTo?: string }) {
  const several = lengths.length > 0
  const change = (i: number, patch: Partial<Length>) => onLengths(lengths.map((l, j) => (j === i ? { ...l, ...patch } : l)))
  return (
    <div className="grid content-start gap-3">
      {several ? (
        <div role="group" aria-labelledby="lengths-label" className="grid gap-2">
          <p id="lengths-label" className="text-sm leading-none font-medium">Lengths guests can choose</p>
          <input type="hidden" name="lengths" value={JSON.stringify(lengths)} />
          {lengths.map((l, i) => (
            <div key={i} className="flex items-center gap-2 text-sm">
              <Input type="number" min={5} max={480} step={5} value={l.minutes} onChange={(ev) => change(i, { minutes: ev.target.value })} aria-label={`Length ${i + 1} in minutes`} aria-invalid={!!errors.lengths} className="w-20" />
              <span className="text-muted-foreground">minutes</span>
              <span className="text-muted-foreground ml-1">$</span>
              <Input inputMode="decimal" value={l.price} onChange={(ev) => change(i, { price: ev.target.value })} placeholder="Free" aria-label={`Price for length ${i + 1}`} aria-invalid={!!errors.lengths} className="w-20" />
              <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove length ${i + 1}`} disabled={lengths.length <= 2} onClick={() => onLengths(lengths.filter((_, j) => j !== i))}><Trash2 /></Button>
            </div>
          ))}
          {lengths.length < MAX_LENGTHS && <Button type="button" variant="ghost" size="sm" className="justify-self-start" onClick={() => onLengths([...lengths, { minutes: '', price: '' }])}><Plus /> Add a length</Button>}
          {errors.lengths
            ? <p className="text-destructive text-xs">{errors.lengths}</p>
            : <p className="text-muted-foreground text-xs">Guests pick one first, then see the times with room for it. Leave every price blank if it’s free.</p>}
        </div>
      ) : (
        <Field id="durationMinutes" label="Length (minutes)" type="number" min={5} max={480} step={5} value={minutes} onChange={(ev) => onMinutes(ev.target.value)} error={errors.durationMinutes} />
      )}
      {group ? null : upgradeTo && !several ? (
        <p className="text-muted-foreground text-xs">Letting guests choose from several lengths is part of {upgradeTo}. <Link href={PLAN_PATH} className="text-primary hover:underline">See what’s included</Link></p>
      ) : (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={several} onChange={(ev) => {
            const first = Number(minutes) || 30
            if (!ev.target.checked) onMinutes(lengths[0].minutes)
            onLengths(ev.target.checked ? [{ minutes: String(first), price: '' }, { minutes: String(Math.min(first * 2, 480)), price: '' }] : [])
          }} className="accent-primary size-4" />
          Let guests choose from several lengths
        </label>
      )}
    </div>
  )
}

type HostMode = 'one' | 'shared' | 'everyone'

/** Who takes the page's calls (D-061, D-095): shown to owners and administrators only. */
export interface HostChoice {
  options: { id: string; name: string }[]
  mode: HostMode
  hostId: string
  pool: string[]
  businessName: string
}

function HostPicker({ choice, values, error }: { choice: HostChoice; values?: Record<string, string>; error?: string }) {
  const [mode, setMode] = useState<HostMode>((values?.hostMode as HostMode | undefined) ?? choice.mode)
  const [pool, setPool] = useState<string[]>(values?.poolHost !== undefined ? values.poolHost.split(',').filter(Boolean) : choice.pool)
  const hostId = values?.hostMembershipId || choice.hostId || choice.options[0]?.id || ''
  const people = (explanation: string) => (
    <div className="ml-6 grid gap-2">
      <p className="text-muted-foreground text-xs">{explanation}</p>
      {choice.options.map((o) => (
        <label key={o.id} className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="poolHost" value={o.id} checked={pool.includes(o.id)} onChange={(ev) => setPool(ev.target.checked ? [...pool, o.id] : pool.filter((x) => x !== o.id))} className="accent-primary size-4" />
          {o.name}
        </label>
      ))}
    </div>
  )
  return (
    <fieldset className="grid gap-3 rounded-lg border p-4">
      <legend className="px-1 text-sm font-medium">Who hosts?</legend>
      <input type="hidden" name="hostMode" value={mode} />
      <label className="flex items-center gap-2 text-sm">
        <input type="radio" checked={mode === 'one'} onChange={() => setMode('one')} className="accent-primary size-4" />
        One person
      </label>
      {mode === 'one' && (
        <select name="hostMembershipId" defaultValue={hostId} aria-label="Host" className={`${selectClass} ml-6 max-w-xs`}>
          {choice.options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
      )}
      <label className="flex items-center gap-2 text-sm">
        <input type="radio" checked={mode === 'shared'} onChange={() => setMode('shared')} className="accent-primary size-4" />
        Whoever’s free from a group
      </label>
      {mode === 'shared' && people('Guests see every time at least one of these people is free. Each booking goes to someone who is, shared out evenly, and stays with them if it’s moved.')}
      <label className="flex items-center gap-2 text-sm">
        <input type="radio" checked={mode === 'everyone'} onChange={() => setMode('everyone')} className="accent-primary size-4" />
        Several people together
      </label>
      {mode === 'everyone' && people('Guests only see times when all of these people are free. Each booking goes on everyone’s schedule.')}
      {choice.options.length <= 1 && <p className="text-muted-foreground text-xs">Only people who take bookings can host. Invite others from Team.</p>}
      {error && <p className="text-destructive text-xs">{error}</p>}
    </fieldset>
  )
}

export function BookingPageForm({ action, defaults, usualHours, businessSlug, submitLabel, paymentsReady, hostChoice, zoomAvailable, meetAvailable, connectGoogle, upgradeTo }: { action: (prev: BookingPageState, fd: FormData) => Promise<BookingPageState>; defaults: PageDefaults; /** Where hours of its own start from. */ usualHours: WeeklyWindow[]; businessSlug: string; submitLabel: string; paymentsReady: boolean; hostChoice?: HostChoice; zoomAvailable: boolean; meetAvailable: boolean; /** They host this themselves and haven’t connected Google Calendar. */ connectGoogle: boolean; /** On Free: the plan that adds charging for bookings and questions of their own. */ upgradeTo?: string }) {
  const [state, formAction, pending] = useActionState<BookingPageState, FormData>(action, {})
  const v = (k: Exclude<keyof PageDefaults, 'questions' | 'lengths' | 'hours' | 'reminders'>) => state.values?.[k] ?? String(defaults[k])
  const [price, setPrice] = useState(v('price'))
  const [approval, setApproval] = useState(state.values ? state.values.needsApproval === 'on' : defaults.needsApproval)
  const [questions, setQuestions] = useState<BookingQuestion[]>(() => {
    try {
      return state.values?.questions ? JSON.parse(state.values.questions) : defaults.questions
    } catch {
      return defaults.questions
    }
  })
  const [minutes, setMinutes] = useState(v('durationMinutes'))
  const [lengths, setLengths] = useState<Length[]>(() => {
    try {
      return state.values?.lengths ? JSON.parse(state.values.lengths) : defaults.lengths
    } catch {
      return defaults.lengths
    }
  })
  const [reminders, setReminders] = useState<number[]>(() => {
    try {
      return state.values?.reminders ? JSON.parse(state.values.reminders) : defaults.reminders
    } catch {
      return defaults.reminders
    }
  })
  const [ownHours, setOwnHours] = useState(Boolean(state.values ? state.values.hours : defaults.hours))
  const { days, update, weekly } = useDays(defaults.hours ?? usualHours)
  const [group, setGroup] = useState((state.values ? state.values.groupEvent : defaults.places) !== '')
  const several = lengths.length > 0
  const priced = several ? lengths.some((l) => l.price.trim() !== '') : price.trim() !== ''
  const whenPaid = approval && !group ? 'once their booking is accepted' : 'when they book'
  const [title, setTitle] = useState(v('title'))
  const [slug, setSlug] = useState(v('slug'))
  const [slugEdited, setSlugEdited] = useState(Boolean(defaults.slug))
  const [locationType, setLocationType] = useState(v('locationType'))
  const shownSlug = slugEdited ? slug : pageSlugify(title)
  const e = state.errors ?? {}
  const offered = (type: string) => type === defaults.locationType || (type === 'zoom' ? zoomAvailable : type === 'google_meet' ? meetAvailable : true)

  return (
    <form action={formAction} onReset={keepChoices} className="grid gap-5" noValidate>
      <Field id="title" label="Name" value={title} onChange={(ev) => setTitle(ev.target.value)} placeholder="30-minute meeting" error={e.title} autoFocus={!defaults.title} />
      <div className="grid gap-1.5">
        <Label htmlFor="slug">Link</Label>
        <div className="flex items-center gap-1.5">
          <span className="text-muted-foreground shrink-0 text-sm">schedulefa.st{bookingPath(businessSlug)}/</span>
          <Input id="slug" name="slug" value={shownSlug} aria-invalid={!!e.slug} placeholder="30min" onChange={(ev) => { setSlugEdited(true); setSlug(ev.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-')) }} />
        </div>
        {e.slug ? <p className="text-destructive text-xs">{e.slug}</p> : defaults.slug && shownSlug !== defaults.slug && <p className="text-muted-foreground text-xs">Your old link will keep working. It’ll go to this one.</p>}
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="description">Description <span className="text-muted-foreground font-normal">(optional)</span></Label>
        <textarea id="description" name="description" defaultValue={v('description')} rows={3} maxLength={1000} placeholder="What it’s for, and anything guests should bring." className={textareaClass} />
        {e.description && <p className="text-destructive text-xs">{e.description}</p>}
      </div>
      {hostChoice && <HostPicker choice={hostChoice} values={state.values} error={e.host} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <LengthPicker minutes={minutes} onMinutes={setMinutes} lengths={lengths} onLengths={setLengths} errors={e} upgradeTo={upgradeTo} group={group} />
        <div className="grid min-w-0 content-start gap-1.5">
          <Label htmlFor="locationType">Where</Label>
          <select id="locationType" name="locationType" value={locationType} onChange={(ev) => setLocationType(ev.target.value)} className={`${selectClass} w-full min-w-0`}>
            {LOCATION_TYPES.filter((l) => offered(l.value)).map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
          </select>
          {e.locationType && <p className="text-destructive text-xs">{e.locationType}</p>}
        </div>
      </div>
      <div className="grid gap-2">
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="groupEvent" checked={group} onChange={(ev) => {
            setGroup(ev.target.checked)
            // One length for everyone who comes.
            if (ev.target.checked && several) {
              setMinutes(lengths[0].minutes)
              setLengths([])
            }
          }} className="accent-primary mt-0.5 size-4 shrink-0" />
          <span>Let several guests book the same time<span className="text-muted-foreground block text-xs">For classes, workshops and open sessions. Guests see how many places are left, never who else is coming.</span></span>
        </label>
        {group && (
          <div className="ml-6 max-w-48">
            <Field id="places" label="Most guests at a time" type="number" min={MIN_PLACES} max={MAX_PLACES} defaultValue={v('places') || '10'} error={e.places} />
          </div>
        )}
      </div>
      {makesOwnLink(locationType) ? (
        <p className="text-muted-foreground -mt-2 text-xs">
          {locationType === 'zoom'
            ? `Each ${group ? 'group' : 'booking'} gets its own meeting on the host’s Zoom account, sent with the confirmation. Hosts connect Zoom in Settings → Integrations.`
            : connectGoogle
              ? <>Each {group ? 'group' : 'booking'} gets its own Google Meet link once you’ve <Link href="/app/settings/integrations" className="text-primary hover:underline">connected Google Calendar</Link>. Until then, you’d send guests a link yourself.</>
              : `Each ${group ? 'group' : 'booking'} gets its own Google Meet link, sent with the confirmation.${group ? ' Guests ask to join when they open it, and the host lets them in.' : ''}${hostChoice ? ' Hosts connect Google Calendar in Settings → Integrations.' : ''}`}
        </p>
      ) : (
        <Field id="locationDetail" label="Location details" defaultValue={v('locationDetail')} hint={locationHint[locationType]} error={e.locationDetail} />
      )}
      <fieldset className="grid gap-3 rounded-lg border p-4 text-sm">
        <legend className="px-1 font-medium">Hours</legend>
        <input type="hidden" name="hours" value={ownHours ? JSON.stringify(weekly) : ''} />
        <label className="flex items-center gap-2">
          <input type="radio" name="hoursMode" checked={!ownHours} onChange={() => setOwnHours(false)} className="accent-primary size-4" />
          Use {hostChoice ? 'the host’s' : 'your'} usual hours
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="hoursMode" checked={ownHours} onChange={() => setOwnHours(true)} className="accent-primary size-4" />
          Set hours just for this event type
        </label>
        {ownHours && <>
          <DayRows days={days} update={update} offLabel="Not offered" className="max-sm:-mx-4 max-sm:rounded-none max-sm:border-x-0" />
          {e.hours && <p className="text-destructive text-xs">{e.hours}</p>}
          <p className="text-muted-foreground text-xs">In {hostChoice ? 'each host’s' : 'your'} own time zone. {hostChoice ? 'Opening hours, time' : 'Time'} off, hours set for one date and busy calendars still apply.</p>
        </>}
      </fieldset>
      <fieldset className="grid gap-4 rounded-lg border p-4">
        <legend className="px-1 text-sm font-medium">Scheduling rules</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="minNoticeMinutes" label="Minimum notice (minutes)" type="number" min={0} step={15} defaultValue={v('minNoticeMinutes')} hint="240 = guests must book at least 4 hours ahead." error={e.minNoticeMinutes} />
          <Field id="windowDays" label="Booking window (days)" type="number" min={1} max={365} defaultValue={v('windowDays')} hint="How far ahead guests can book." error={e.windowDays} />
          <Field id="bufferBeforeMinutes" label="Buffer before (minutes)" type="number" min={0} max={240} step={5} defaultValue={v('bufferBeforeMinutes')} hint="Free time needed before each booking." error={e.bufferBeforeMinutes} />
          <Field id="bufferAfterMinutes" label="Buffer after (minutes)" type="number" min={0} max={240} step={5} defaultValue={v('bufferAfterMinutes')} hint="Free time needed after each booking." error={e.bufferAfterMinutes} />
          <Field id="maxPerDay" label={group ? 'Most sessions a day' : 'Most bookings a day'} type="number" min={1} max={100} defaultValue={v('maxPerDay')} placeholder="No limit" hint={`Once you reach it, that day closes.${hostChoice ? ' With a group, each person has their own count.' : ''} Leave blank for no limit.`} error={e.maxPerDay} />
        </div>
      </fieldset>
      {!group && (
        <fieldset className="grid gap-3 rounded-lg border p-4">
          <legend className="px-1 text-sm font-medium">Approval</legend>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="needsApproval" checked={approval} onChange={(ev) => setApproval(ev.target.checked)} className="accent-primary mt-0.5 size-4 shrink-0" />
            <span>Accept each booking {hostChoice ? 'first' : 'yourself'}<span className="text-muted-foreground block text-xs">Guests send a request, and it’s only booked once {hostChoice ? 'a host' : 'you'} accept{hostChoice ? 's' : ''}. We hold the time for up to {ANSWER_DAYS} days while {hostChoice ? 'they' : 'you'} decide.</span></span>
          </label>
        </fieldset>
      )}
      <fieldset className="grid gap-4 rounded-lg border p-4">
        <legend className="px-1 text-sm font-medium">Price</legend>
        {upgradeTo && !defaults.price && !several ? (
          <p className="text-sm">
            <input type="hidden" name="refundCutoffHours" value={v('refundCutoffHours')} />
            It’s free to book. Charging for bookings is part of {upgradeTo}. <Link href={PLAN_PATH} className="text-primary hover:underline">See what’s included</Link>
          </p>
        ) : <>
        <div className="grid gap-4 sm:grid-cols-2">
          {several ? <p className="text-sm">Each length has its own price, which you set next to the lengths above. Guests pay by card {whenPaid}.</p> : <div className="grid gap-1.5">
            <Label htmlFor="price">Price (USD)</Label>
            <div className="flex items-center gap-1.5">
              <span className="text-muted-foreground text-sm">$</span>
              <Input id="price" name="price" inputMode="decimal" value={price} onChange={(ev) => setPrice(ev.target.value)} placeholder="Free" aria-invalid={!!e.priceCents} />
            </div>
            {e.priceCents ? <p className="text-destructive text-xs">{e.priceCents}</p> : <p className="text-muted-foreground text-xs">Leave blank if it’s free. Otherwise {group ? 'each guest pays' : 'guests pay'} by card {whenPaid}.</p>}
          </div>}
          <Field id="refundCutoffHours" label="Full refund if cancelled at least (hours before)" type="number" min={0} max={720} defaultValue={v('refundCutoffHours')} hint="Guests who cancel later aren’t refunded. If you cancel, they’re always refunded." error={e.refundCutoffHours} />
        </div>
        {priced && !paymentsReady && (
          <Alert variant="warning"><AlertDescription>Guests can’t book and pay until Stripe is connected and ready in Settings → Integrations.</AlertDescription></Alert>
        )}
        </>}
      </fieldset>
      <fieldset className="grid gap-4 rounded-lg border p-4">
        <legend className="px-1 text-sm font-medium">Questions for guests</legend>
        <p className="text-muted-foreground -mt-1 text-xs">Guests always give their name and email.{upgradeTo ? '' : ' Ask anything else you need here.'}</p>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="askNotes" defaultChecked={state.values ? state.values.askNotes === 'on' : defaults.askNotes} className="accent-primary size-4" />
          Let guests add an optional note (“Anything else you’d like to share?”)
        </label>
        {!group && <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="allowOthers" defaultChecked={state.values ? state.values.allowOthers === 'on' : defaults.allowOthers} className="accent-primary mt-0.5 size-4 shrink-0" />
          <span>Let guests bring others<span className="text-muted-foreground block text-xs">They can add up to {MAX_OTHERS} people, who are emailed the invitation and any changes. Only the guest who booked can move or cancel it.</span></span>
        </label>}
        <input type="hidden" name="questions" value={JSON.stringify(questions)} />
        {upgradeTo && (
          <p className="text-sm">
            {questions.length ? `Guests still answer the questions below, but changing them is part of ${upgradeTo}.` : `Asking your own questions is part of ${upgradeTo}.`}{' '}
            <Link href={PLAN_PATH} className="text-primary hover:underline">See what’s included</Link>
          </p>
        )}
        <QuestionsEditor questions={questions} onChange={setQuestions} locked={Boolean(upgradeTo)} />
        {e.questions && <p className="text-destructive text-xs">{e.questions}</p>}
      </fieldset>
      <fieldset className="grid gap-3 rounded-lg border p-4">
        <legend className="px-1 text-sm font-medium">Reminder emails</legend>
        <input type="hidden" name="reminders" value={JSON.stringify(reminders)} />
        {upgradeTo ? (
          <p className="text-sm">
            <input type="hidden" name="reminderNote" value={v('reminderNote')} />
            Guests get a confirmation when they book. Reminding them before it starts is part of {upgradeTo}. <Link href={PLAN_PATH} className="text-primary hover:underline">See what’s included</Link>
          </p>
        ) : <>
          {reminders.length === 0 && <p className="text-sm">Guests won’t be reminded.</p>}
          {reminders.map((minutes, i) => (
            <div key={i} className="flex items-center gap-2 text-sm">
              <select value={minutes} aria-label={`Reminder ${i + 1}`} className={selectClass} onChange={(ev) => setReminders(reminders.map((m, j) => (j === i ? Number(ev.target.value) : m)))}>
                {[...new Set([...REMINDER_TIMES, minutes])].sort((a, b) => a - b).map((m) => <option key={m} value={m} disabled={m !== minutes && reminders.includes(m)}>{reminderLabel(m)}</option>)}
              </select>
              before
              <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove reminder ${i + 1}`} onClick={() => setReminders(reminders.filter((_, j) => j !== i))}><Trash2 /></Button>
            </div>
          ))}
          {reminders.length < MAX_REMINDERS && (
            <Button type="button" variant="ghost" size="sm" className="justify-self-start" onClick={() => setReminders([...reminders, [1440, 60, 10080].find((m) => !reminders.includes(m))!])}><Plus /> Add a reminder</Button>
          )}
          {reminders.length > 0 ? (
            <div className="grid gap-1.5">
              <Label htmlFor="reminderNote">Your own words <span className="text-muted-foreground font-normal">(optional)</span></Label>
              <textarea id="reminderNote" name="reminderNote" defaultValue={v('reminderNote')} rows={2} maxLength={MAX_REMINDER_NOTE} placeholder="What to bring, or where to park." aria-invalid={!!e.reminderNote} className={textareaClass} />
              {e.reminderNote ? <p className="text-destructive text-xs">{e.reminderNote}</p> : <p className="text-muted-foreground text-xs">Added to each reminder, with the time and place. Guests who book after a reminder’s time has passed don’t get that one.</p>}
            </div>
          ) : <input type="hidden" name="reminderNote" value={v('reminderNote')} />}
        </>}
        {e.reminders && <p className="text-destructive text-xs">{e.reminders}</p>}
      </fieldset>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="active" defaultChecked={state.values ? state.values.active === 'on' : defaults.active} className="accent-primary size-4" />
        On (guests can book it)
      </label>
      {state.message && <Alert variant="destructive"><AlertDescription>{state.message}</AlertDescription></Alert>}
      <Button type="submit" className="justify-self-start" disabled={pending}>{pending ? 'Saving…' : submitLabel}</Button>
    </form>
  )
}

/** `locked`: existing questions can be read and removed, but not changed or added to. */
export function QuestionsEditor({ questions, onChange, locked = false }: { questions: BookingQuestion[]; onChange: (q: BookingQuestion[]) => void; locked?: boolean }) {
  const update = (i: number, patch: Partial<BookingQuestion>) => onChange(questions.map((q, j) => (j === i ? { ...q, ...patch } : q)))
  return (
    <div className="grid gap-3">
      {questions.map((q, i) => {
        const choice = q.type === 'single' || q.type === 'multiple'
        return (
          <div key={q.id} className="bg-muted/40 grid gap-3 rounded-md border p-3">
            <div className="flex items-start gap-2">
              <Input aria-label={`Question ${i + 1}`} value={q.label} maxLength={200} disabled={locked} placeholder="What would you like to talk about?" onChange={(ev) => update(i, { label: ev.target.value })} />
              <Button type="button" variant="ghost" size="icon-sm" aria-label="Remove question" onClick={() => onChange(questions.filter((_, j) => j !== i))}><Trash2 /></Button>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <select aria-label="Answer type" value={q.type} disabled={locked} className={selectClass} onChange={(ev) => update(i, { type: ev.target.value as BookingQuestion['type'], options: ev.target.value === 'single' || ev.target.value === 'multiple' ? (q.options.length ? q.options : ['', '']) : [] })}>
                {QUESTION_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={q.required} disabled={locked} onChange={(ev) => update(i, { required: ev.target.checked })} className="accent-primary size-4" />
                Required
              </label>
            </div>
            {choice && (
              <div className="grid gap-2">
                {q.options.map((o, k) => (
                  <div key={k} className="flex items-center gap-2">
                    <Input aria-label={`Choice ${k + 1}`} value={o} maxLength={100} disabled={locked} placeholder={`Choice ${k + 1}`} onChange={(ev) => update(i, { options: q.options.map((x, m) => (m === k ? ev.target.value : x)) })} />
                    <Button type="button" variant="ghost" size="icon-sm" aria-label="Remove choice" disabled={locked || q.options.length <= 2} onClick={() => update(i, { options: q.options.filter((_, m) => m !== k) })}><Trash2 /></Button>
                  </div>
                ))}
                {!locked && q.options.length < 20 && <Button type="button" variant="ghost" size="sm" className="justify-self-start" onClick={() => update(i, { options: [...q.options, ''] })}><Plus /> Add choice</Button>}
              </div>
            )}
          </div>
        )
      })}
      {!locked && questions.length < MAX_QUESTIONS && (
        <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={() => onChange([...questions, { id: newQuestionId(), label: '', type: 'short', options: [], required: false }])}>
          <Plus /> Add a question
        </Button>
      )}
    </div>
  )
}
