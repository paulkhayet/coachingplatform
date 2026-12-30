'use client'

import { useState } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Field, Hint, TextField } from '@/components/ui/field'
import { NativeSelect } from '@/components/ui/native-select'
import { formatCents, parseDollars } from '@/lib/booking/money'
import { MAX_SESSIONS } from '@/lib/booking/sessions-left'
import type { PageDefaults } from '@/app/app/booking-pages/defaults'
import { BookingPageForm, type HostChoice } from '@/app/app/booking-pages/form'
import type { BookingPageState } from '@/app/app/booking-pages/save'

export interface PackageDetails { name: string; sessions: string; price: string }
/** What a new package can copy its sessions' settings from. */
export interface Start { id: string; label: string; package: boolean; defaults: PageDefaults; hostChoice?: HostChoice }

type Fields = Pick<React.ComponentProps<typeof BookingPageForm>, 'action' | 'usualHours' | 'paymentsReady' | 'zoomAvailable' | 'meetAvailable' | 'connectGoogle' | 'connectZoom' | 'upgradeTo' | 'look' | 'hostName'>

/** A package (D-172): what it costs and how many sessions it has, then the settings an event type has. */
export function PackageForm({ about = { name: '', sessions: '', price: '' }, blank, hostChoice, starts = [], sold = 0, editing = false, today: _today, ...fields }: Fields & { about?: PackageDetails; blank: PageDefaults; hostChoice?: HostChoice; starts?: Start[]; sold?: number; editing?: boolean; today?: string }) {
  const [v, setV] = useState(about)
  const [startId, setStartId] = useState('')
  const start = starts.find((s) => s.id === startId)
  const change = (patch: Partial<PackageDetails>) => setV((now) => ({ ...now, ...patch }))
  const [cents, sessions] = [parseDollars(v.price), Number(v.sessions)]
  const each = cents && sessions > 1 && Number.isInteger(sessions) ? formatCents(Math.round(cents / sessions)) : null

  const top = ({ errors: e = {} }: BookingPageState) => (
    <Card>
      <CardContent className="grid gap-5 sm:grid-cols-2">
        <div className="sm:col-span-2"><TextField id="packageName" label="Name" value={v.name} onChange={(ev) => change({ name: ev.target.value })} error={e.packageName} hint="What people see before they buy it." placeholder="8 coaching sessions" maxLength={80} autoFocus={!editing} /></div>
        <TextField id="packageSessions" label="Sessions" type="number" min={1} max={MAX_SESSIONS} placeholder="8" value={v.sessions} onChange={(ev) => change({ sessions: ev.target.value })} error={e.packageSessions} />
        <TextField id="packagePrice" label="Price for all of them" inputMode="decimal" before="$" placeholder="360" value={v.price} onChange={(ev) => change({ price: ev.target.value })} error={e.packagePrice} hint={each ? `That’s ${each} a session.` : 'In US dollars, paid by card.'} />
        {editing && sold > 0 && <Hint className="-mt-1 sm:col-span-2">{sold === 1 ? 'One person has' : `${sold} people have`} bought this. What they bought stays the same.</Hint>}
      </CardContent>
    </Card>
  )

  return (
    <BookingPageForm
      // Copying something else fills in its settings. The name and price stay as typed.
      key={startId}
      {...fields}
      defaults={start?.defaults ?? blank}
      hostChoice={start?.hostChoice ?? hostChoice}
      submitLabel={editing ? 'Save changes' : 'Create package'}
      status={editing ? 'on' : 'new'}
      client={{
        top,
        prepaid: true,
        start: starts.length > 0 && (
          <Field id="start" label="Start from" hint={start ? 'Copies its settings, for you to change.' : 'Set up the sessions from scratch, or copy something you’ve made before.'}>
            <NativeSelect id="start" value={startId} onChange={(ev) => setStartId(ev.target.value)}>
              <option value="">Blank</option>
              {[{ label: 'Event types', of: starts.filter((s) => !s.package) }, { label: 'Packages', of: starts.filter((s) => s.package) }].map(({ label, of }) => of.length > 0 && (
                <optgroup key={label} label={label}>{of.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</optgroup>
              ))}
            </NativeSelect>
          </Field>
        ),
        bottom: <p className="text-sm max-sm:sr-only">{editing ? 'Its link stays the same' : 'You get a link to send people'}</p>,
      }}
    />
  )
}
