'use client'

import { useState } from 'react'
import { Field } from '@/components/ui/field'
import { NativeSelect } from '@/components/ui/native-select'
import type { TypedTime } from '@/lib/booking/open-times'
import type { PageDefaults } from '../defaults'
import { BookingPageForm, type HostChoice } from '../form'
import { WhenCard } from './when'

/** An event type a one-off can copy its settings from. */
export interface Start {
  id: string
  label: string
  defaults: PageDefaults
  hostChoice?: HostChoice
}

type Fields = Pick<React.ComponentProps<typeof BookingPageForm>, 'action' | 'usualHours' | 'paymentsReady' | 'zoomAvailable' | 'meetAvailable' | 'connectGoogle' | 'connectZoom' | 'upgradeTo' | 'saved' | 'look' | 'hostName'>

/** Everything about a one-off meeting (D-167): what it is, when, and the settings an event type has. */
export function OneOffForm({ blank, hostChoice, starts, times: picked, today, zone, editing = false, ...fields }: Fields & { /** What the settings start as. */ blank: PageDefaults; hostChoice?: HostChoice; starts?: Start[]; /** The times it has, or none when it goes by the usual hours. */ times?: TypedTime[]; today: string; zone: string; editing?: boolean }) {
  const [startId, setStartId] = useState('')
  const start = starts?.find((s) => s.id === startId)
  const [exact, setExact] = useState(!editing || Boolean(picked))
  const [times, setTimes] = useState<TypedTime[]>(picked?.length ? picked : [{ date: '', start: '09:00', end: '12:00' }])
  return (
    <BookingPageForm
      // Copying something else fills in its settings. The times stay as picked.
      key={startId}
      {...fields}
      defaults={start?.defaults ?? blank}
      hostChoice={start?.hostChoice ?? hostChoice}
      submitLabel={editing ? 'Save changes' : 'Create link'}
      status={editing ? 'on' : 'new'}
      client={{
        oneOff: { exact, when: ({ errors }) => <WhenCard {...{ exact, times, today, zone }} onExact={setExact} onTimes={setTimes} error={errors?.openTimes} /> },
        start: starts && starts.length > 0 && (
          <Field id="start" label="Start from" hint={start ? 'Copies its settings, for you to change.' : 'Set it up from scratch, or copy an event type.'}>
            <NativeSelect id="start" value={startId} onChange={(ev) => setStartId(ev.target.value)}>
              <option value="">Blank</option>
              {starts.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </NativeSelect>
          </Field>
        ),
        bottom: <p className="text-sm max-sm:sr-only">{editing ? 'Its link stays the same' : 'The first person to book it gets it'}</p>,
      }}
    />
  )
}
