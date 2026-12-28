'use client'

import { useState } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Choice } from '@/components/ui/choice'
import { Field, Hint, TextField } from '@/components/ui/field'
import { NativeSelect } from '@/components/ui/native-select'
import { MAX_SESSIONS, sessionsText } from '@/lib/booking/sessions-left'
import type { PageDefaults } from '../defaults'
import { BookingPageForm, type HostChoice } from '../form'
import type { BookingPageState } from '../save'

/** Who a link is for and how much they can book. */
export interface ClientDetails {
  name: string
  email: string
  sessions: string
  noLimit: boolean
  /** The last day they can book, like "2027-03-31", or nothing. */
  until: string
}

/** What a new link can copy its settings from. */
export interface Start {
  id: string
  label: string
  /** Another client's link, rather than an event type. */
  link: boolean
  defaults: PageDefaults
  hostChoice?: HostChoice
}

const NOBODY: ClientDetails = { name: '', email: '', sessions: '', noLimit: false, until: '' }

type Fields = Pick<React.ComponentProps<typeof BookingPageForm>, 'action' | 'usualHours' | 'paymentsReady' | 'zoomAvailable' | 'meetAvailable' | 'connectGoogle' | 'connectZoom' | 'upgradeTo' | 'saved' | 'look' | 'hostName'>

/** Everything about one client's link (D-138): who it's for, then the settings an event type has. */
export function ClientLinkForm({ client = NOBODY, blank, hostChoice, starts, today, used = 0, editing = false, ...fields }: Fields & { client?: ClientDetails; /** What the settings start as. */ blank: PageDefaults; hostChoice?: HostChoice; starts?: Start[]; /** Where the business is. */ today: string; /** How many sessions they've booked. */ used?: number; editing?: boolean }) {
  const [who, setWho] = useState(client)
  const [send, setSend] = useState(true)
  const [startId, setStartId] = useState('')
  const start = starts?.find((s) => s.id === startId)
  const change = (patch: Partial<ClientDetails>) => setWho((w) => ({ ...w, ...patch }))

  const top = ({ errors: e = {} }: BookingPageState) => (
    <Card>
      <CardContent className="grid gap-5 sm:grid-cols-2">
        <TextField id="clientName" label="Client’s name" autoComplete="off" maxLength={120} value={who.name} onChange={(ev) => change({ name: ev.target.value })} error={e.clientName} autoFocus={!editing} />
        <TextField id="clientEmail" label="Client’s email" type="email" autoComplete="off" value={who.email} onChange={(ev) => change({ email: ev.target.value })} error={e.clientEmail} />
        <div className="grid content-start gap-2.5">
          <TextField id="sessions" label="How many sessions" type="number" min={1} max={MAX_SESSIONS} placeholder={who.noLimit ? 'No limit' : '8'} disabled={who.noLimit} value={who.noLimit ? '' : who.sessions} onChange={(ev) => change({ sessions: ev.target.value })} error={e.sessions} />
          <Choice name="noLimit" checked={who.noLimit} onChange={(ev) => change({ noLimit: ev.target.checked })}>No limit</Choice>
        </div>
        <TextField id="until" label="Last day" optional type="date" min={today} value={who.until} onChange={(ev) => change({ until: ev.target.value })} error={e.until} hint="They can’t book a time after this day." />
        {editing && <Hint className="-mt-1 sm:col-span-2">{used ? `They’ve booked ${sessionsText(used)} so far.` : 'They haven’t booked any yet.'}{!who.noLimit && ' A session they cancel goes back to them. If one should still count, lower the number.'}</Hint>}
      </CardContent>
    </Card>
  )

  return (
    <BookingPageForm
      // Copying something else fills in its settings. Who it's for stays as typed.
      key={startId}
      {...fields}
      defaults={start?.defaults ?? blank}
      hostChoice={start?.hostChoice ?? hostChoice}
      submitLabel={editing ? 'Save changes' : 'Create link'}
      status={editing ? 'on' : 'new'}
      client={{
        top,
        start: starts && starts.length > 0 && (
          <Field id="start" label="Start from" hint={!start ? 'Set it up from scratch, or copy something you’ve made before.' : start.link ? 'Copies all its settings, for you to change.' : 'Copies its settings, for you to change. Its price isn’t copied.'}>
            <NativeSelect id="start" value={startId} onChange={(ev) => setStartId(ev.target.value)}>
              <option value="">Blank</option>
              {[{ label: 'Event types', of: starts.filter((s) => !s.link) }, { label: 'Client links', of: starts.filter((s) => s.link) }].map(({ label, of }) => of.length > 0 && (
                <optgroup key={label} label={label}>{of.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</optgroup>
              ))}
            </NativeSelect>
          </Field>
        ),
        bottom: editing
          ? <p className="text-sm max-sm:sr-only">What they’ve booked stays as it is</p>
          : <Choice name="send" checked={send} onChange={(ev) => setSend(ev.target.checked)}>Email it to them</Choice>,
      }}
    />
  )
}
