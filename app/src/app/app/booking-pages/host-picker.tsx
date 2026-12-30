import { useEffect, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Choice } from '@/components/ui/choice'
import { Field, FieldError, Hint } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import type { WeeklyWindow } from '@/db/schema'
import { MAX_POOLS, splitHosts, type LocationType, type PageHost } from '@/lib/booking/hosting'
import { makesOwnLink } from '@/lib/booking/meeting'
import { LOCATION_TYPES } from '@/lib/booking/schemas'
import { daysText } from '@/lib/booking/summaries'
import { cn } from '@/lib/utils'
import { DayRows, useDays } from '../availability/forms'

type HostMode = 'one' | 'shared' | 'everyone'

/** Who takes the page's calls (D-061, D-095), for people who can choose. */
export interface HostChoice {
  options: { id: string; name: string }[]
  /** Who can be the only host, when that isn't everyone listed (D-155). */
  alone?: string[]
  /** The person choosing, when they'd usually be the host themselves. */
  me?: string
  mode: HostMode
  hostId: string
  /** The group, with what each has of their own there (D-150). */
  people: PageHost[]
  guestPicks: boolean
  businessName: string
}

/** What's picked right now. Someone who's unticked keeps their settings, in case they're ticked again. */
export interface HostPick extends Pick<HostChoice, 'mode' | 'hostId' | 'guestPicks'> {
  chosen: string[]
  own: Record<string, PageHost>
}

const plain = (id: string): PageHost => ({ id, pool: null, priority: 0, hours: null, locationType: null, locationDetail: null })

export const firstPick = ({ mode, hostId, people, options, guestPicks }: HostChoice): HostPick => ({
  mode, hostId: hostId || options[0]?.id || '', guestPicks,
  chosen: people.map((p) => p.id),
  own: Object.fromEntries(people.map((p) => [p.id, p])),
})

/** The people chosen for a group, in the order they're listed. */
const chosenHosts = ({ options }: HostChoice, { chosen, own }: HostPick) => options.filter((o) => chosen.includes(o.id)).map((o) => ({ ...(own[o.id] ?? plain(o.id)), name: o.name }))

/** Who a guest's emails would name, and where they'd meet. From a group it's whoever takes the booking, so the first of them stands in. */
export function pickedHosts(choice: HostChoice, pick: HostPick) {
  if (pick.mode === 'one') return { names: choice.options.find((o) => o.id === pick.hostId)?.name ?? '' }
  const hosts = chosenHosts(choice, pick)
  if (pick.mode === 'shared') return { names: hosts[0]?.name ?? '', place: hosts[0] }
  const { always, pools } = splitHosts({ hostMembershipId: null, needsEveryone: true }, hosts)
  return { names: new Intl.ListFormat('en', { type: 'conjunction' }).format([...always, ...pools.map((p) => p[0])].map((h) => h.name)) }
}

const PRIORITIES = [{ value: 1, label: 'High' }, { value: 0, label: 'Normal' }, { value: -1, label: 'Low' }]
const NEW_PLACE: Partial<Record<LocationType, string>> = { phone: 'I’ll call you.' }

const listed = (names: string[], type: 'conjunction' | 'disjunction') => new Intl.ListFormat('en', { type }).format(names)

/** "Each booking is with Maria and either Ben or Cat." */
function eachBooking(hosts: (PageHost & { name: string })[]) {
  const { always, pools } = splitHosts({ hostMembershipId: null, needsEveryone: true }, hosts)
  if (!pools.length || always.length + pools.length < 2) return null
  return `Each booking is with ${listed([...always.map((h) => h.name), ...pools.map((p) => (p.length === 1 ? p[0].name : `${p.length === 2 ? 'either' : 'one of'} ${listed(p.map((h) => h.name), 'disjunction')}`))], 'conjunction')}.`
}

export function HostPicker({ choice, pick, onPick, usualHours, offered, guestsChoose, error }: {
  choice: HostChoice
  pick: HostPick
  onPick: (change: Partial<HostPick>) => void
  /** Where someone's own hours start from. */
  usualHours: WeeklyWindow[]
  /** Whether bookings can be held there. */
  offered: (type: LocationType) => boolean
  /** Off at group events and on client links. */
  guestsChoose: boolean
  error?: string
}) {
  const { mode, hostId, chosen } = pick
  const hosts = chosenHosts(choice, pick)
  const set = (id: string, change: Partial<PageHost>) => onPick({ own: { ...pick.own, [id]: { ...(pick.own[id] ?? plain(id)), ...change } } })
  const pools = Math.max(0, ...hosts.map((h) => h.pool ?? 0))
  const summary = mode === 'everyone' ? eachBooking(hosts) : null
  const people = (explanation: string) => (
    <div className="ml-6.5 grid grid-cols-1 gap-3 pb-1">
      <Hint>{explanation}</Hint>
      <input type="hidden" name="hosts" value={JSON.stringify(hosts.map(({ name: _name, ...h }) => ({ ...h, locationDetail: h.locationDetail ?? '' })))} />
      <ul className="@container divide-y rounded-lg border">
        {choice.options.map((o) => (
          <Person key={o.id} name={o.name} together={mode === 'everyone'} pools={pools} host={chosen.includes(o.id) ? pick.own[o.id] ?? plain(o.id) : null} usualHours={usualHours} offered={offered}
            onChosen={(on) => onPick({ chosen: on ? [...chosen, o.id] : chosen.filter((x) => x !== o.id) })} onChange={(change) => set(o.id, change)} />
        ))}
      </ul>
      {summary && <p role="status" className="text-sm">{summary}</p>}
      {mode === 'shared' && guestsChoose && (
        <Choice name="guestPicks" checked={pick.guestPicks} onChange={(ev) => onPick({ guestPicks: ev.target.checked })} hint="They see everyone’s name and photo, and can still take whoever’s free. Choosing someone shows only that person’s times.">Let guests choose who they meet</Choice>
      )}
    </div>
  )
  return (
    <fieldset className="grid grid-cols-1 gap-2.5">
      <legend className="mb-2.5 text-sm leading-none font-medium">Who hosts?</legend>
      <input type="hidden" name="hostMode" value={mode} />
      <Choice type="radio" checked={mode === 'one'} onChange={() => onPick({ mode: 'one' })}>One person</Choice>
      {mode === 'one' && (
        <NativeSelect name="hostMembershipId" value={hostId} onChange={(ev) => onPick({ hostId: ev.target.value })} aria-label="Host" className="ml-6.5 w-[calc(100%-1.625rem)] max-w-xs">
          {choice.options.filter((o) => choice.alone?.includes(o.id) ?? true).map((o) => <option key={o.id} value={o.id}>{o.id === choice.me ? `${o.name} (you)` : o.name}</option>)}
        </NativeSelect>
      )}
      <Choice type="radio" checked={mode === 'shared'} onChange={() => onPick({ mode: 'shared' })}>Whoever’s free from a group</Choice>
      {mode === 'shared' && people('Guests see every time at least one of these people is free. Each booking goes to someone who is, shared out evenly, and stays with them if it’s moved.')}
      <Choice type="radio" checked={mode === 'everyone'} onChange={() => onPick({ mode: 'everyone' })}>Several people together</Choice>
      {mode === 'everyone' && people('Guests only see times that work for everyone who’s always there. If some of you take turns, one person who’s free joins each booking.')}
      {choice.options.length <= 1 && <Hint>Only people who take bookings can host. Invite others from Team.</Hint>}
      {error && <FieldError>{error}</FieldError>}
    </fieldset>
  )
}

/** One person who can host: whether they do, and what's different about them. */
function Person({ name, host, together, pools, usualHours, offered, onChosen, onChange }: {
  name: string
  /** Null while they aren't chosen. */
  host: PageHost | null
  together: boolean
  /** How many groups take turns so far. */
  pools: number
  usualHours: WeeklyWindow[]
  offered: (type: LocationType) => boolean
  onChosen: (on: boolean) => void
  onChange: (change: Partial<PageHost>) => void
}) {
  const [open, setOpen] = useState(false)
  // Who's asked first only matters when they aren't always there.
  const inTurn = !together || Boolean(host?.pool)
  const place = !together && host?.locationType ? LOCATION_TYPES.find((l) => l.value === host.locationType)?.label : null
  const differences = host ? [
    inTurn && host.priority !== 0 && `${host.priority > 0 ? 'High' : 'Low'} priority`,
    host.hours && (host.hours.length ? `Only ${daysText(host.hours.map((w) => w.day))}` : 'No days yet'),
    place,
  ].filter(Boolean).join(' · ') : ''
  return (
    <li>
      <div className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1.5 px-3.5 py-2">
        <Choice checked={Boolean(host)} onChange={(ev) => onChosen(ev.target.checked)} hint={differences || undefined} className="min-w-36 flex-1 break-words">{name}</Choice>
        {host && (
          <div className="flex items-center gap-1.5 @max-sm:contents">
            {together && (
              // On phones it has a line to itself, under the name.
              <div className="w-full @max-sm:order-last @max-sm:pl-6.5 @sm:w-44">
                <NativeSelect aria-label={`When ${name} joins`} value={host.pool ?? 0} onChange={(ev) => onChange({ pool: Number(ev.target.value) || null })}>
                  <option value={0}>Always there</option>
                  {/* Another group is only worth offering once there's one before it. */}
                  {Array.from({ length: Math.min(MAX_POOLS, Math.max(1, pools + 1)) }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{pools > 1 || n > 1 ? `Takes turns, group ${n}` : 'Takes turns'}</option>)}
                </NativeSelect>
              </div>
            )}
            <Button type="button" variant="ghost" size="sm" className="text-muted-foreground -mr-2" aria-expanded={open} aria-label={`Settings for ${name}`} onClick={() => setOpen(!open)}>
              Settings <ChevronDown aria-hidden="true" className={cn('transition-transform duration-150', open && 'rotate-180')} />
            </Button>
          </div>
        )}
      </div>
      {host && open && <PersonSettings {...{ name, host, together, inTurn, usualHours, offered, onChange }} />}
    </li>
  )
}

function PersonSettings({ name, host, together, inTurn, usualHours, offered, onChange }: { name: string; host: PageHost; together: boolean; inTurn: boolean; usualHours: WeeklyWindow[]; offered: (type: LocationType) => boolean; onChange: (change: Partial<PageHost>) => void }) {
  const id = (field: string) => `${field}-${host.id}`
  const first = name.split(' ')[0]
  return (
    <div className="bg-muted/40 grid grid-cols-1 gap-4 border-t px-3.5 py-4">
      <div className="grid grid-cols-1 gap-4 @md:grid-cols-2">
        {inTurn && (
          <Field id={id('priority')} label="Priority" hint="Bookings go to the highest one who’s free, and are shared evenly between equals.">
            <NativeSelect id={id('priority')} value={host.priority} onChange={(ev) => onChange({ priority: Number(ev.target.value) })} aria-describedby={`${id('priority')}-note`}>
              {PRIORITIES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </NativeSelect>
          </Field>
        )}
        {!together && (
          <Field id={id('place')} label="Where" hint={host.locationType && makesOwnLink(host.locationType) ? `${first} needs to connect ${host.locationType === 'zoom' ? 'Zoom' : 'Google Calendar'} in Settings → Integrations.` : host.locationType ? undefined : 'Guests are told where once they’ve booked.'}>
            <NativeSelect id={id('place')} value={host.locationType ?? ''} onChange={(ev) => { const type = (ev.target.value || null) as LocationType | null; onChange({ locationType: type, locationDetail: (type && NEW_PLACE[type]) ?? null }) }}>
              <option value="">Same as the event type</option>
              {LOCATION_TYPES.filter((l) => l.value === host.locationType || offered(l.value)).map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
            </NativeSelect>
            {host.locationType && !makesOwnLink(host.locationType) && (
              <Input value={host.locationDetail ?? ''} maxLength={500} aria-label={`Where ${name} meets guests`} placeholder={host.locationType === 'video_link' ? 'https://' : host.locationType === 'phone' ? 'I’ll call you' : 'Address'} onChange={(ev) => onChange({ locationDetail: ev.target.value })} />
            )}
          </Field>
        )}
      </div>
      <Field id={id('hours')} label="Hours" hint={host.hours ? `In ${first}’s own time zone. Their time off and busy calendars still apply.` : undefined}>
        <NativeSelect id={id('hours')} className="@md:w-[calc(50%-0.5rem)]" value={host.hours ? 'own' : ''} onChange={(ev) => onChange({ hours: ev.target.value ? usualHours : null })}>
          <option value="">Same as the event type</option>
          <option value="own">Set hours just for {first}</option>
        </NativeSelect>
        {host.hours && <OwnHours initial={host.hours} onChange={(hours) => onChange({ hours })} />}
      </Field>
    </div>
  )
}

/** A week of hours, for one person on this event type. */
function OwnHours({ initial, onChange }: { initial: WeeklyWindow[]; onChange: (hours: WeeklyWindow[]) => void }) {
  const { days, update, toggle, weekly } = useDays(initial)
  const now = JSON.stringify(weekly)
  // They're kept with the rest of what's picked, so folding this away doesn't lose them.
  useEffect(() => {
    if (now !== JSON.stringify(initial)) onChange(weekly)
    // Only when the hours themselves change.
  }, [now])
  return <DayRows days={days} update={update} toggle={toggle} offLabel="Not offered" className="mt-2" />
}
