'use client'

import { useActionState, useEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { Plus, Trash2 } from 'lucide-react'
import { Alert, AlertDescription, FormMessage } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Choice } from '@/components/ui/choice'
import { Field, FieldError, Hint, Optional, TextField } from '@/components/ui/field'
import { Fold, Folds } from '@/components/ui/fold'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { FREE_FEE_PERCENT } from '@/lib/billing/plans'
import { ANSWER_DAYS } from '@/lib/booking/answers'
import { MAX_PLACES, MIN_PLACES } from '@/lib/booking/group'
import { MAX_LENGTHS } from '@/lib/booking/lengths'
import { bookingPath } from '@/lib/booking/links'
import { makesOwnLink } from '@/lib/booking/meeting'
import { MAX_OTHERS } from '@/lib/booking/others'
import type { AutoEmail } from '@/lib/booking/auto-emails'
import type { ReminderSample, SenderLook } from '@/lib/booking/reminder-sample'
import { MAX_REMINDERS, MAX_REMINDER_NOTE, REMINDER_TIMES, reminderLabel } from '@/lib/booking/reminders'
import { LOCATION_TYPES, MAX_CANCEL_POLICY, pageSlugify } from '@/lib/booking/schemas'
import { afterSummary, daysText, guestsSummary, priceSummary, questionsSummary, emailsSummary, remindersSummary, rulesSummary, type Rules } from '@/lib/booking/summaries'
import { holdsPlaces, type TemplatePart } from '@/lib/booking/template-parts'
import { MAX_LOOKAHEAD_DAYS } from '@/lib/booking/when'
import { keepChoices } from '@/lib/forms'
import { PLAN_PATH } from '@/lib/settings-paths'
import { cn } from '@/lib/utils'
import type { FieldErrors } from '@/lib/validation'
import type { BookingQuestion, WeeklyWindow } from '@/db/schema'
import { DayRows, useDays } from '../availability/forms'
import { MOST_FIELDS } from '@/lib/booking/limits'
import type { PageDefaults } from './defaults'
import { AfterBookingEditor } from './after-booking'
import { EmailsEditor } from './emails-editor'
import { HostPicker, firstPick, pickedHosts, type HostChoice } from './host-picker'
import { QuestionsEditor } from './questions-editor'
import type { BookingPageState } from './save'

export type { HostChoice }

// Only loaded once someone opens the emails.
const EmailPreview = dynamic(() => import('./email-preview').then((m) => m.EmailPreview), { ssr: false })

/** Who books it: any guest, or the one client a link is for (D-138). `Who` starts a sentence. */
interface Words { Who: string; who: string; them: string }
const GUESTS: Words = { Who: 'Guests', who: 'guests', them: 'guests' }
const CLIENT: Words = { Who: 'They', who: 'they', them: 'them' }

const locationHint = (type: string, { Who }: Words) => ({
  video_link: `Your meeting link, or how you’ll send one. ${Who} see it once they’ve booked.`,
  phone: `${Who} give their phone number when they book. Say who calls, e.g. “I’ll call you.”`,
  in_person: `The address. ${Who} see it once they’ve booked.`,
})[type]

/** What a link's form has instead of an event type's own link and on/off switch: a client link's (D-138), or a one-off's (D-167). */
export interface ClientParts {
  /** Who it's for and how much they can book. Gets what was wrong last time. */
  top?: (state: BookingPageState) => React.ReactNode
  /** A one-off: whoever opens it can book it, once. `when` replaces the usual hours, and `exact` says it's offered at picked times only. */
  oneOff?: { when: (state: BookingPageState) => React.ReactNode; exact: boolean }
  /** A package (D-172), which is paid for all at once, so its sessions have no price of their own. */
  prepaid?: boolean
  /** Above the name: what to copy. */
  start?: React.ReactNode
  /** Beside the button. */
  bottom: React.ReactNode
}

type Part = 'hours' | 'rules' | 'guests' | 'price' | 'questions' | 'after' | 'reminders' | 'emails'
/** The folded part each mistake is in, so it can be opened. The rest are always on show. */
const PART_OF: Record<string, Part> = {
  hours: 'hours',
  minNoticeMinutes: 'rules', windowDays: 'rules', bufferBeforeMinutes: 'rules', bufferAfterMinutes: 'rules', maxPerDay: 'rules', maxPerWeek: 'rules', maxPerMonth: 'rules',
  places: 'guests', cancelPolicy: 'guests',
  priceCents: 'price', refundCutoffHours: 'price',
  questions: 'questions',
  afterUrl: 'after', afterLinks: 'after',
  reminders: 'reminders', reminderNote: 'reminders',
  emails: 'emails',
}

type Length = PageDefaults['lengths'][number]

/** The event type's length, or the lengths guests choose from and what each costs (D-100). */
function LengthPicker({ words: { Who, who, them }, minutes, onMinutes, lengths, onLengths, onSeveral, prepaid, errors }: { words: Words; prepaid?: boolean; minutes: string; onMinutes: (m: string) => void; lengths: Length[]; onLengths: (l: Length[]) => void; /** Left out when there can only be one: its plan doesn't include a choice, or it's a group event. */ onSeveral?: () => void; errors: FieldErrors }) {
  const change = (i: number, patch: Partial<Length>) => onLengths(lengths.map((l, j) => (j === i ? { ...l, ...patch } : l)))
  if (!lengths.length) {
    return (
      <div className="grid content-start gap-1.5">
        <TextField id="durationMinutes" label="Length" type="number" min={5} max={480} step={5} after="minutes" value={minutes} onChange={(ev) => onMinutes(ev.target.value)} error={errors.durationMinutes ?? errors.lengths} />
        {onSeveral && <Button type="button" variant="ghost" size="sm" className="text-primary -ml-2.5 justify-self-start" onClick={onSeveral}><Plus /> Let {them} choose from several</Button>}
      </div>
    )
  }
  return (
    <div role="group" aria-labelledby="lengths-label" className="grid min-w-0 grid-cols-1 content-start gap-2">
      <p id="lengths-label" className="text-sm leading-none font-medium">Lengths {who} can choose</p>
      <input type="hidden" name="lengths" value={JSON.stringify(lengths)} />
      {lengths.map((l, i) => (
        <div key={i} className="flex items-center gap-2 text-sm">
          <Input type="number" min={5} max={480} step={5} after="minutes" value={l.minutes} onChange={(ev) => change(i, { minutes: ev.target.value })} aria-label={`Length ${i + 1} in minutes`} aria-invalid={!!errors.lengths || undefined} className="min-w-0 flex-3" />
          {!prepaid && <Input inputMode="decimal" before="$" value={l.price} onChange={(ev) => change(i, { price: ev.target.value })} placeholder="Free" aria-label={`Price for length ${i + 1}`} aria-invalid={!!errors.lengths || undefined} className="min-w-0 flex-2" />}
          <Button type="button" variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={`Remove length ${i + 1}`} onClick={() => onLengths(lengths.filter((_, j) => j !== i))}><Trash2 /></Button>
        </div>
      ))}
      {errors.lengths ? <FieldError>{errors.lengths}</FieldError> : <Hint>{prepaid ? 'They pick one each time they book.' : <>{Who} pick one first. Leave every price blank if {Who === 'They' ? 'they don’t pay here' : 'it’s free'}.</>}</Hint>}
      {lengths.length < MAX_LENGTHS && <Button type="button" variant="ghost" size="sm" className="text-primary -ml-2.5 justify-self-start" onClick={() => onLengths([...lengths, { minutes: '', price: '' }])}><Plus /> Add a length</Button>}
    </div>
  )
}

const UNITS = [{ minutes: 1440, label: 'days' }, { minutes: 60, label: 'hours' }, { minutes: 1, label: 'minutes' }]

/** Minimum notice, typed in whichever unit suits it. It's saved in minutes. */
function NoticeField({ value, onChange, error, who }: { who: string; value: string; onChange: (minutes: string) => void; error?: string }) {
  const [unit, setUnit] = useState(() => (Number(value) ? UNITS.find((u) => Number(value) % u.minutes === 0)!.minutes : 60))
  const [typed, setTyped] = useState(() => (value === '' || Number.isNaN(Number(value)) ? value : String(Number(value) / unit)))
  const change = (text: string, per: number) => {
    setTyped(text)
    setUnit(per)
    onChange(text.trim() === '' || Number.isNaN(Number(text)) ? text : String(Math.round(Number(text) * per)))
  }
  return (
    <Rule id="notice" label="Minimum notice" hint={`How long before it starts ${who} can still book.`} error={error}>
      <input type="hidden" name="minNoticeMinutes" value={value} />
      <div className="flex gap-2">
        <Input id="notice" type="number" min={0} value={typed} onChange={(ev) => change(ev.target.value, unit)} aria-invalid={!!error || undefined} aria-describedby="notice-note" className="min-w-0 flex-1" />
        <NativeSelect aria-label="Unit for minimum notice" value={unit} onChange={(ev) => change(typed, Number(ev.target.value))} className="w-28">
          {UNITS.toReversed().map((u) => <option key={u.minutes} value={u.minutes}>{u.label}</option>)}
        </NativeSelect>
      </div>
    </Rule>
  )
}

/** A setting with its words on the left and its field on the right. */
function Rule({ id, label, hint, error, children }: { id: string; label: React.ReactNode; hint: React.ReactNode; error?: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-x-8 gap-y-1.5 sm:grid-cols-[minmax(0,1fr)_14rem] sm:items-center">
      <Label htmlFor={id} className="sm:self-end">{label}</Label>
      <div className="grid gap-1.5 sm:row-span-2 sm:self-center">{children}</div>
      {error ? <FieldError id={`${id}-note`} className="sm:self-start">{error}</FieldError> : <Hint id={`${id}-note`} className="sm:self-start">{hint}</Hint>}
    </div>
  )
}

export function BookingPageForm({ action, defaults, usualHours, businessSlug, submitLabel, saved = false, paymentsReady, hostChoice, zoomAvailable, meetAvailable, connectGoogle: noGoogle, connectZoom: noZoom, upgradeTo, status, full = false, client, look, hostName, groups, kept = [], template }: { action: (prev: BookingPageState, fd: FormData) => Promise<BookingPageState>; defaults: PageDefaults; /** Where hours of its own start from. */ usualHours: WeeklyWindow[]; businessSlug?: string; submitLabel: React.ReactNode; /** It has just been saved. */ saved?: boolean; paymentsReady: boolean; hostChoice?: HostChoice; zoomAvailable: boolean; meetAvailable: boolean; /** Whoever is filling this in hasn’t connected Google Calendar, which matters when they host it. */ connectGoogle: boolean; /** The same for Zoom. */ connectZoom: boolean; /** On Free: the plan that adds charging for bookings and questions of their own. */ upgradeTo?: string; status: 'new' | 'on' | 'off'; /** Their plan can't have another one on, so this one can only be saved turned off. */ full?: boolean; client?: ClientParts; /** How their emails look, for the reminder preview. */ look: SenderLook; /** Who hosts, when there's nobody to choose from. */ hostName: string; /** The team's groups it can go in, and the one it's in (D-152). */ groups?: { options: { id: string; name: string }[]; current: string }; /** It's someone's copy of a template, which keeps these parts the same for everyone (D-157). */ kept?: TemplatePart[]; /** It's a template itself: who gets it, and what goes beside the button. */ template?: { choices: React.ReactNode; bottom: React.ReactNode } }) {
  const words = client ? CLIENT : GUESTS
  const { Who, who, them } = words
  // We know who books a client link, but not who'll open a one-off.
  const oneOff = client?.oneOff
  const known = Boolean(client && !oneOff)
  const [state, formAction, pending] = useActionState<BookingPageState, FormData>(action, {})
  const v = (k: Exclude<keyof PageDefaults, 'questions' | 'lengths' | 'hours' | 'reminders' | 'reminderNote' | 'emails' | 'afterLinks' | 'locationDetail'>) => state.values?.[k] ?? String(defaults[k])
  const [title, setTitle] = useState(defaults.title)
  const [slug, setSlug] = useState(defaults.slug)
  const [slugEdited, setSlugEdited] = useState(Boolean(defaults.slug))
  const [minutes, setMinutes] = useState(String(defaults.durationMinutes))
  const [lengths, setLengths] = useState<Length[]>(defaults.lengths)
  const [locationType, setLocationType] = useState(defaults.locationType)
  // Each way to meet keeps its own details, so a phone call never says “I’ll email you the meeting link”.
  const [locationDetails, setLocationDetails] = useState<Record<string, string>>({ [defaults.locationType]: defaults.locationDetail })
  // Guests give their number for a phone call, so it starts with the host calling.
  const locationDetail = locationDetails[locationType] ?? (locationType === 'phone' ? 'I’ll call you.' : '')
  const [pick, setPick] = useState(hostChoice && firstPick(hostChoice))
  // The person filling this in hosts it by themselves, so it's their calendar, hours and answers.
  const mine = !template && (!hostChoice || (pick?.mode === 'one' && pick.hostId === hostChoice.me))
  const keeps = (part: TemplatePart) => kept.includes(part)
  const [connectGoogle, connectZoom] = [mine && noGoogle, mine && noZoom]
  const [ownHours, setOwnHours] = useState(Boolean(defaults.hours))
  const { days, update, toggle, weekly } = useDays(defaults.hours ?? usualHours)
  const [rules, setRules] = useState<Rules>({ minNoticeMinutes: String(defaults.minNoticeMinutes), windowDays: String(defaults.windowDays), bufferBeforeMinutes: String(defaults.bufferBeforeMinutes), bufferAfterMinutes: String(defaults.bufferAfterMinutes), maxPerDay: defaults.maxPerDay, maxPerWeek: defaults.maxPerWeek, maxPerMonth: defaults.maxPerMonth })
  const [group, setGroup] = useState(defaults.places !== '')
  const [places, setPlaces] = useState(defaults.places || '10')
  const [others, setOthers] = useState(defaults.allowOthers)
  const [approval, setApproval] = useState(defaults.needsApproval)
  const [listed, setListed] = useState(defaults.listed)
  const [policy, setPolicy] = useState(defaults.cancelPolicy)
  const [after, setAfter] = useState({ own: defaults.afterUrl !== '', url: defaults.afterUrl, links: defaults.afterLinks })
  const [price, setPrice] = useState(defaults.price)
  const [refundHours, setRefundHours] = useState(String(defaults.refundCutoffHours))
  const [questions, setQuestions] = useState<BookingQuestion[]>(defaults.questions)
  const [note, setNote] = useState(defaults.askNotes)
  const [reminders, setReminders] = useState<number[]>(defaults.reminders)
  const [reminderNote, setReminderNote] = useState(defaults.reminderNote)
  const [emails, setEmails] = useState<AutoEmail[]>(defaults.emails)
  const [changed, setChanged] = useState(false)

  const e = state.errors ?? {}
  const mistakes = Object.keys(e)
  const [open, setOpen] = useState<ReadonlySet<Part>>(new Set())
  const fold = (part: Part) => ({
    open: open.has(part),
    onOpenChange: (on: boolean) => setOpen((o) => (o.has(part) === on ? o : new Set(on ? [...o, part] : [...o].filter((p) => p !== part)))),
    wrong: mistakes.some((k) => PART_OF[k] === part),
  })

  // After a mistake, open the parts it's in, then go to the first one.
  const [seen, setSeen] = useState(state)
  if (seen !== state) {
    setSeen(state)
    setOpen(new Set([...open, ...mistakes.flatMap((k) => PART_OF[k] ?? [])]))
  }
  const form = useRef<HTMLFormElement>(null)
  useEffect(() => {
    if (!state.errors) return
    const first = form.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-slot="field-error"]')
    first?.focus({ preventScroll: true })
    first?.scrollIntoView({ block: 'center' })
  }, [state])

  const several = lengths.length > 0
  const priced = several ? lengths.some((l) => l.price.trim() !== '') : price.trim() !== ''
  const whenPaid = approval && !group ? 'once their booking is accepted' : 'when they book'
  const shownSlug = slugEdited ? slug : pageSlugify(title)
  const offered = (type: string) => type === defaults.locationType || (type === 'zoom' ? zoomAvailable : type === 'google_meet' ? meetAvailable : true)
  const rule = (key: keyof Rules) => ({ id: key, name: key, type: 'number', value: rules[key], onChange: (ev: React.ChangeEvent<HTMLInputElement>) => setRules((r) => ({ ...r, [key]: ev.target.value })), 'aria-invalid': !!e[key] || undefined, 'aria-describedby': `${key}-note` })
  const locked = Boolean(upgradeTo)
  // Pressing the main button makes it bookable, unless it already is or can't be (D-129).
  const turnsOn = status !== 'on' && !full && !state.full
  /** What a reminder would say as the form is now. Anything missing or half-typed gets a stand-in. */
  const sample = (): ReminderSample => {
    const picked = hostChoice && pick && pickedHosts(hostChoice, pick)
    const place = picked?.place?.locationType ? { type: picked.place.locationType, detail: picked.place.locationDetail ?? '' } : { type: locationType, detail: locationDetail }
    const length = Number(several ? lengths[0].minutes : minutes)
    return {
      title: title.trim().slice(0, 80) || (known ? 'Coaching session' : '30-minute meeting'),
      hosts: picked?.names || hostName,
      minutes: Number.isInteger(length) && length >= 5 && length <= 480 ? length : 30,
      severalLengths: several,
      locationType: place.type as ReminderSample['locationType'],
      locationDetail: place.detail.slice(0, 500),
      makesLink: place.type === 'zoom' ? !connectZoom : !connectGoogle,
      group,
      needsApproval: approval && !group,
      price: (several ? lengths[0].price : price).slice(0, 20),
      note: reminderNote,
      cancelPolicy: policy.trim(),
    }
  }
  // Weekly and monthly limits come with Pro and Team (D-160). Ones set before a downgrade can still be changed.
  const mosts = MOST_FIELDS.filter((f) => !locked || f.name === 'maxPerDay' || defaults[f.name])
  const badge = locked && <Badge variant="accent">{upgradeTo}</Badge>
  /** For a folded part the template keeps the same. */
  const same = (part: TemplatePart) => (keeps(part) ? { disabled: true, badge: <Badge variant="outline" className="max-sm:hidden">From the template</Badge> } : {})

  // One length has its price under Price; several have theirs beside each length. Changing between them keeps it.
  const offerSeveral = () => {
    const first = Number(minutes) || 30
    setLengths([{ minutes: String(first), price }, { minutes: String(Math.min(first * 2, 480)), price }])
  }
  const changeLengths = (next: Length[]) => {
    if (next.length > 1) return setLengths(next)
    setMinutes(next[0].minutes)
    setPrice(next[0].price)
    setLengths([])
  }

  return (
    <form ref={form} action={formAction} onReset={keepChoices} onChange={() => setChanged(true)} onSubmit={() => setChanged(false)} className="grid grid-cols-1 gap-5" noValidate>
      {client?.top?.(state)}
      <Card>
        <CardContent className="@container grid grid-cols-1 gap-5">
          {client?.start}
          <div className={cn('grid grid-cols-1 gap-5', !client && '@xl:grid-cols-2')}>
            <TextField id="title" label={known ? 'What they’re booking' : 'Name'} value={title} onChange={(ev) => setTitle(ev.target.value)} placeholder={known ? 'Coaching session' : oneOff ? 'Second interview' : '30-minute meeting'} maxLength={client && 80} error={e.title} autoFocus={!client && !defaults.title} disabled={keeps('name')} />
            {businessSlug && <TextField id="slug" label="Link" before={<span className="inline-block max-w-40 truncate align-bottom max-sm:max-w-44">{bookingPath(businessSlug)}/</span>} value={shownSlug} placeholder="30min" autoCapitalize="none" spellCheck={false} error={e.slug}
              hint={template ? `Each person’s link ends with their name, like ${(shownSlug || '30min').slice(0, 24)}-ana-lopez.` : defaults.slug && shownSlug !== defaults.slug ? 'Your old link will keep working. It’ll go to this one.' : undefined}
              onChange={(ev) => { setSlugEdited(true); setSlug(ev.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-')) }} />}
          </div>
          <div className="grid grid-cols-1 gap-5 @xl:grid-cols-2">
            <fieldset disabled={keeps('length')} className="grid min-w-0 content-start"><LengthPicker words={words} minutes={minutes} onMinutes={setMinutes} lengths={lengths} onLengths={changeLengths} onSeveral={group || locked || keeps('length') ? undefined : offerSeveral} prepaid={client?.prepaid} errors={e} /></fieldset>
            <fieldset disabled={keeps('where')} className="grid min-w-0 content-start gap-2">
              <Field id="locationType" label="Where" error={e.locationType}>
                <NativeSelect id="locationType" name="locationType" value={locationType} onChange={(ev) => setLocationType(ev.target.value)}>
                  {LOCATION_TYPES.filter((l) => offered(l.value)).map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
                </NativeSelect>
              </Field>
              {makesOwnLink(locationType) ? (
                <Hint className="-mt-0.5">
                  {locationType === 'zoom'
                    ? connectZoom
                      ? <>Each {group ? 'group' : 'booking'} gets its own Zoom link once you’ve <Link href="/app/settings/integrations" className="text-primary hover:underline">connected Zoom</Link>. Until then, you’d send {them} a link yourself.</>
                      : `Each ${group ? 'group' : 'booking'} gets its own Zoom link, sent with the confirmation.${!mine ? ' Hosts connect Zoom in Settings → Integrations.' : ''}`
                    : connectGoogle
                      ? <>Each {group ? 'group' : 'booking'} gets its own Google Meet link once you’ve <Link href="/app/settings/integrations" className="text-primary hover:underline">connected Google Calendar</Link>. Until then, you’d send {them} a link yourself.</>
                      : `Each ${group ? 'group' : 'booking'} gets its own Google Meet link, sent with the confirmation.${group ? ' Guests ask to join when they open it, and the host lets them in.' : ''}${!mine ? ' Hosts connect Google Calendar in Settings → Integrations.' : ''}`}
                </Hint>
              ) : (
                <div className="grid gap-1.5">
                  <Input name="locationDetail" aria-label="Location details" value={locationDetail} onChange={(ev) => setLocationDetails((all) => ({ ...all, [locationType]: ev.target.value }))} placeholder={locationType === 'video_link' ? 'https://' : locationType === 'phone' ? 'I’ll call you' : 'Address'} aria-invalid={!!e.locationDetail || undefined} aria-describedby="where-note" />
                  {e.locationDetail ? <FieldError id="where-note">{e.locationDetail}</FieldError> : <Hint id="where-note">{locationHint(locationType, words)}</Hint>}
                </div>
              )}
            </fieldset>
          </div>
          <Field id="description" label="Description" optional error={e.description}>
            <Textarea id="description" name="description" defaultValue={v('description')} rows={3} maxLength={1000} placeholder={`What it’s for, and anything ${who} should bring.`} aria-invalid={!!e.description || undefined} disabled={keeps('name')} />
          </Field>
          {hostChoice && pick && <HostPicker choice={hostChoice} pick={pick} onPick={(change) => setPick((now) => now && { ...now, ...change })} usualHours={usualHours} offered={offered} guestsChoose={!client && !group} error={e.host} />}
          {groups && groups.options.length > 0 && (
            <Field id="groupId" label="Group" hint="Guests also find it on this group’s own page.">
              <NativeSelect id="groupId" name="groupId" defaultValue={groups.current} className="sm:max-w-72">
                <option value="">None</option>
                {groups.options.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </NativeSelect>
            </Field>
          )}
        </CardContent>
      </Card>

      {oneOff?.when(state)}

      <Folds>
        {!oneOff && <Fold title="Hours" summary={ownHours ? `Its own: ${daysText(weekly.map((w) => w.day))}` : `${mine ? 'Your' : 'The host’s'} usual hours`} {...fold('hours')} {...same('hours')}>
          <input type="hidden" name="hours" value={ownHours ? JSON.stringify(weekly) : ''} />
          <div className="grid gap-2.5">
            <Choice type="radio" name="hoursMode" checked={!ownHours} onChange={() => setOwnHours(false)}>Use {mine ? 'your' : 'the host’s'} usual hours</Choice>
            <Choice type="radio" name="hoursMode" checked={ownHours} onChange={() => setOwnHours(true)}>Set hours just for this {client ? 'client' : 'event type'}</Choice>
          </div>
          {ownHours && (
            <div className="grid gap-2">
              <DayRows days={days} update={update} toggle={toggle} offLabel="Not offered" />
              {e.hours && <FieldError>{e.hours}</FieldError>}
              <Hint>In {mine ? 'your' : 'each host’s'} own time zone. {mine ? 'Time' : 'Opening hours, time'} off, hours set for one date and busy calendars still apply.</Hint>
            </div>
          )}
        </Fold>}

        <Fold title="Scheduling rules" summary={rulesSummary(oneOff ? { ...rules, maxPerDay: '', maxPerWeek: '', maxPerMonth: '', ...(oneOff.exact ? { windowDays: '' } : {}) } : rules)} {...fold('rules')} {...same('rules')}>
          <NoticeField who={who} value={rules.minNoticeMinutes} onChange={(minNoticeMinutes) => setRules((r) => ({ ...r, minNoticeMinutes }))} error={e.minNoticeMinutes} />
          {oneOff?.exact ? <input type="hidden" name="windowDays" value={MAX_LOOKAHEAD_DAYS} /> : <Rule id="windowDays" label="Booking window" hint={client ? `How far ahead they can book, up to ${MAX_LOOKAHEAD_DAYS} days.` : 'How far ahead guests can book.'} error={e.windowDays}><Input min={1} max={client ? MAX_LOOKAHEAD_DAYS : 365} after="days" {...rule('windowDays')} /></Rule>}
          <Rule id="bufferBeforeMinutes" label="Buffer before" hint="Free time needed before each booking." error={e.bufferBeforeMinutes}><Input min={0} max={240} step={5} after="minutes" {...rule('bufferBeforeMinutes')} /></Rule>
          <Rule id="bufferAfterMinutes" label="Buffer after" hint="Free time needed after each booking." error={e.bufferAfterMinutes}><Input min={0} max={240} step={5} after="minutes" {...rule('bufferAfterMinutes')} /></Rule>
          {!oneOff && <Rule id="maxPerDay" label={group ? 'Most sessions' : 'Most bookings'} error={e.maxPerDay ?? e.maxPerWeek ?? e.maxPerMonth}
            hint={client ? 'How many they can book with this link.' : `Once you reach ${mosts.length > 1 ? 'one, the rest of that day, week or month closes' : 'it, that day closes'}.${!mine ? ' With a group, each person has their own count.' : ''}`}>
            {mosts.map(({ name, max, after }) => <Input key={name} min={1} max={max} placeholder="No limit" after={after} aria-label={`Most ${group ? 'sessions' : 'bookings'} ${after}`} {...rule(name)} aria-describedby="maxPerDay-note" />)}
          </Rule>}
        </Fold>

        <Fold title={client ? 'Who comes' : 'Guests'} summary={guestsSummary({ places: group ? places : '', others, accepts: approval ? (mine ? 'you accept' : 'a host accepts') : null, listed: oneOff ? true : listed, client: known, policy: policy.trim() !== '' })} {...fold('guests')}>
          {!client && <Choice name="groupEvent" disabled={holdsPlaces(kept)} checked={group} onChange={(ev) => {
              setGroup(ev.target.checked)
              // One length for everyone who comes.
              if (ev.target.checked && several) changeLengths(lengths.slice(0, 1))
            }} hint="For classes, workshops and open sessions. Guests see how many places are left, never who else is coming.">Let several guests book the same time</Choice>}
          {group && <TextField id="places" label="Most guests at a time" type="number" min={MIN_PLACES} max={MAX_PLACES} value={places} onChange={(ev) => setPlaces(ev.target.value)} disabled={holdsPlaces(kept)} error={e.places} fieldClassName="ml-6.5 max-w-40" />}
          {!group && <>
            <Choice name="allowOthers" disabled={keeps('guests')} checked={others} onChange={(ev) => setOthers(ev.target.checked)} hint={<>They can add up to {MAX_OTHERS} people, who are emailed the invitation and any changes. Only {known ? 'your client' : oneOff ? 'whoever booked' : 'the guest who booked'} can move or cancel it.</>}>Let {them} bring others</Choice>
            <Choice name="needsApproval" disabled={keeps('guests')} checked={approval} onChange={(ev) => setApproval(ev.target.checked)} hint={<>{Who} send a request, and it’s only booked once {mine ? 'you' : 'a host'} accept{mine ? '' : 's'}. We hold the time for up to {ANSWER_DAYS} days while {mine ? 'you' : 'they'} decide.</>}>Accept each booking {hostChoice || template ? 'first' : 'yourself'}</Choice>
          </>}
          {!client && <Choice name="listed" checked={listed} onChange={(ev) => setListed(ev.target.checked)} hint="Untick this to leave it off the page that lists your event types. Anyone with its own link can still book it.">Show on your booking page</Choice>}
          {locked && !defaults.cancelPolicy ? <input type="hidden" name="cancelPolicy" value="" /> : (
            <Field id="cancelPolicy" label="Cancellation policy" optional error={e.cancelPolicy} hint={`${Who} see it before they book, and in their confirmation and reminder emails.`}>
              <Textarea id="cancelPolicy" name="cancelPolicy" value={policy} onChange={(ev) => setPolicy(ev.target.value)} rows={3} maxLength={MAX_CANCEL_POLICY} placeholder="Please give at least 24 hours’ notice if you can’t make it." disabled={keeps('guests')} aria-invalid={!!e.cancelPolicy || undefined} aria-describedby="cancelPolicy-note" />
            </Field>
          )}
        </Fold>

        {!client?.prepaid && <Fold title="Price" summary={known && !priced ? 'Nothing to pay when they book' : priceSummary(several ? lengths.map((l) => l.price) : [price], refundHours)} {...fold('price')} {...same('length')}>
          {several
            ? <div className="grid gap-1.5"><p className="text-sm">Each length has its own price, which you set next to the lengths above. {known ? `Leave them blank if they’ve paid you already, or pay you another way. Otherwise they pay by card ${whenPaid}, each time.` : `Guests pay by card ${whenPaid}.`}</p>{e.priceCents && <FieldError>{e.priceCents}</FieldError>}</div>
            : (
              <Rule id="price" label={known ? 'Price for each session' : 'Price in US dollars'} hint={known ? `Leave it blank if they’ve paid you already, or pay you another way. Otherwise they pay in US dollars by card ${whenPaid}.` : <>Leave it blank if it’s free. Otherwise {group ? 'each guest pays' : 'guests pay'} by card {whenPaid}.</>} error={e.priceCents}>
                <Input id="price" name="price" inputMode="decimal" before="$" value={price} onChange={(ev) => setPrice(ev.target.value)} placeholder={known ? 'Nothing' : 'Free'} aria-invalid={!!e.priceCents || undefined} aria-describedby="price-note" />
              </Rule>
            )}
          {priced ? <Rule id="refundCutoffHours" label="Full refund if they cancel at least" hint={client ? 'If they cancel later, they aren’t refunded. If you cancel, they always are.' : 'Guests who cancel later aren’t refunded. If you cancel, they’re always refunded.'} error={e.refundCutoffHours}>
            <Input id="refundCutoffHours" name="refundCutoffHours" type="number" min={0} max={720} after="hours before" value={refundHours} onChange={(ev) => setRefundHours(ev.target.value)} aria-invalid={!!e.refundCutoffHours || undefined} aria-describedby="refundCutoffHours-note" />
          </Rule> : <input type="hidden" name="refundCutoffHours" value={refundHours} />}
          {priced && locked && <p className="text-sm">On Free, we keep {FREE_FEE_PERCENT}% of each payment. With {upgradeTo}, we keep nothing.</p>}
          {priced && !paymentsReady && <Alert variant="warning"><AlertDescription>{Who} can’t book and pay until Stripe is connected and ready in Settings → Integrations.</AlertDescription></Alert>}
        </Fold>}

        <Fold title={client ? 'Questions' : 'Questions for guests'} summary={questionsSummary(questions.length, note, { known })} {...fold('questions')} {...same('questions')}>
          <Hint className="-mb-2 text-sm">{known ? 'We already have their name and email. They answer these each time they book.' : `${Who} always give their name and email.`}</Hint>
          <Choice name="askNotes" checked={note} onChange={(ev) => setNote(ev.target.checked)} hint="“Anything else you’d like to share?”">Let {them} add a note</Choice>
          <input type="hidden" name="questions" value={JSON.stringify(questions)} />
          <QuestionsEditor questions={questions} onChange={setQuestions} />
          {e.questions && <FieldError>{e.questions}</FieldError>}
        </Fold>

        {/* A client link always goes back to its own page, for the next session. */}
        {!known && (
          <Fold title="After booking" badge={badge} summary={afterSummary(after)} {...fold('after')} {...same('after')}>
            {locked && !after.own && !after.links.length && !e.afterUrl && !e.afterLinks
              ? <p className="text-sm">With {upgradeTo}, you can send guests to a page of your own, or add your links to ours.</p>
              : <AfterBookingEditor value={after} onChange={setAfter} needsApproval={approval && !group} errors={e} />}
          </Fold>
        )}

        <Fold title="Reminder emails" badge={badge} summary={locked ? 'None' : remindersSummary(reminders)} {...fold('reminders')} {...same('reminders')}>
          <input type="hidden" name="reminders" value={JSON.stringify(reminders)} />
          {locked ? (
            <p className="text-sm">
              <input type="hidden" name="reminderNote" value={reminderNote} />
              {Who} get a confirmation when they book. With {upgradeTo}, they’re also reminded before it starts.
            </p>
          ) : <>
            <div className="grid gap-2">
              {reminders.length === 0 && <p className="text-sm">{Who} won’t be reminded.</p>}
              {reminders.map((minutes, i) => (
                <div key={i} className="flex items-center gap-2 text-sm">
                  <NativeSelect value={minutes} aria-label={`Reminder ${i + 1}`} className="w-36" onChange={(ev) => setReminders(reminders.map((m, j) => (j === i ? Number(ev.target.value) : m)))}>
                    {[...new Set([...REMINDER_TIMES, minutes])].sort((a, b) => a - b).map((m) => <option key={m} value={m} disabled={m !== minutes && reminders.includes(m)}>{reminderLabel(m)}</option>)}
                  </NativeSelect>
                  before
                  <Button type="button" variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={`Remove reminder ${i + 1}`} onClick={() => setReminders(reminders.filter((_, j) => j !== i))}><Trash2 /></Button>
                </div>
              ))}
              {reminders.length < MAX_REMINDERS && (
                <Button type="button" variant="ghost" size="sm" className="text-primary -ml-2.5 justify-self-start" onClick={() => setReminders([...reminders, [1440, 60, 10080].find((m) => !reminders.includes(m))!])}><Plus /> Add a reminder</Button>
              )}
            </div>
            {reminders.length > 0 ? <>
              <div className="grid gap-1.5">
                <Label htmlFor="reminderNote">Your own words <Optional /></Label>
                <Textarea id="reminderNote" name="reminderNote" value={reminderNote} onChange={(ev) => setReminderNote(ev.target.value)} rows={2} maxLength={MAX_REMINDER_NOTE} placeholder="What to bring, or where to park." aria-invalid={!!e.reminderNote || undefined} />
                {e.reminderNote ? <FieldError>{e.reminderNote}</FieldError> : <Hint>Added to each reminder, with the time and place. {client ? 'If they book after a reminder’s time has passed, they don’t get that one.' : 'Guests who book after a reminder’s time has passed don’t get that one.'}</Hint>}
              </div>
              {open.has('reminders') && <EmailPreview look={look} sample={sample()} />}
            </> : <input type="hidden" name="reminderNote" value={reminderNote} />}
          </>}
          {e.reminders && <FieldError>{e.reminders}</FieldError>}
        </Fold>

        <Fold title="Automatic emails" badge={badge} summary={locked && !emails.length ? 'None' : emailsSummary(emails)} {...fold('emails')} {...same('emails')} disabled={false}>
          <input type="hidden" name="emails" value={JSON.stringify(emails)} />
          {locked && !emails.length
            ? <p className="text-sm">With {upgradeTo}, a thank-you or an invitation to book again goes out by itself.</p>
            : <>
              <p className="text-sm">{keeps('emails') ? (emails.length ? 'The template sends these for everyone who has it.' : 'The template doesn’t send any.') : emails.length ? 'Sent for you, in your own words.' : `Thank ${them} afterwards, or invite ${them} to book again. Nothing is sent until you add it here.`}</p>
              <EmailsEditor fixed={keeps('emails')} emails={emails} onChange={setEmails} wrong={Boolean(e.emails)} preview={(email) => <EmailPreview look={look} sample={sample()} email={email} />} />
            </>}
          {e.emails && <FieldError>{e.emails}</FieldError>}
        </Fold>
      </Folds>
      {template?.choices}

      {locked && <Hint className="px-1">Several lengths, weekly limits, a cancellation policy and reminders are part of {upgradeTo}. <Link href={PLAN_PATH} className="text-primary hover:underline">See what’s included</Link></Hint>}

      {/* Always in reach. It stops at the end of the form, above whatever comes next. */}
      <div className="from-background sticky bottom-14 z-10 -mb-3 md:bottom-0 bg-linear-to-t from-60% to-transparent pb-3">
        <div className="bg-card grid gap-3 rounded-xl border p-3 pl-4 shadow-lg shadow-black/8 sm:pl-5 dark:shadow-black/40">
          {state.message && <Alert variant="destructive" className="-ml-2"><AlertDescription>{state.message}</AlertDescription></Alert>}
          <div className="flex items-center justify-between gap-4">
            {client?.bottom ?? template?.bottom ?? <p className="flex items-baseline gap-2 text-sm">
              <span aria-hidden="true" className={cn('size-2 shrink-0 -translate-y-px rounded-full', status === 'on' || (status === 'new' && turnsOn) ? 'bg-success' : 'bg-warning')} />
              {status === 'on' ? 'Guests can book it'
                : status === 'new' && turnsOn ? 'Guests can book it once it’s created'
                // There are two buttons beside it, which leaves a phone little room.
                : status === 'off' && turnsOn ? <><span className="sm:hidden">Off</span><span className="max-sm:hidden">Guests can’t book it yet</span></>
                : 'Guests can’t book it yet'}
            </p>}
            <div className="flex shrink-0 items-center gap-4">
              {!pending && (mistakes.length > 0
                ? <p role="alert" className="text-destructive text-sm max-sm:sr-only">Fix what’s marked in red</p>
                : saved && !changed && <FormMessage state={{ ok: true, message: 'Saved' }} />)}
              {/* The Enter key presses the first one, so it never turns anything on, or another one off (D-130). */}
              <div className="flex items-center gap-2">
                {status === 'off' && turnsOn && <Button type="submit" variant="outline" disabled={pending}>Save<span className="sr-only"> and leave it off</span></Button>}
                <Button type="submit" name="active" value={turnsOn ? 'on' : ''} disabled={pending}>{pending ? 'Saving…' : status === 'off' && turnsOn ? 'Save and turn on' : submitLabel}</Button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </form>
  )
}
