'use client'

import { FieldError } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import type { Destination } from '@/db/schema'
import { MAX_MESSAGE } from '@/lib/booking/routing'
import type { RouteTarget } from '@/lib/booking/routing-forms'

/** A place to send guests while it's being chosen. What isn't in use stays, in case they change their mind back. */
export interface DraftDestination { kind: 'page' | 'person' | 'message' | 'url'; pageId: string; hostId: string; text: string; url: string }

export const draftOf = (to: Destination | null, targets: RouteTarget[]): DraftDestination => ({
  kind: to?.kind === 'page' && to.hostId ? 'person' : to?.kind ?? (targets.length ? 'page' : 'message'),
  pageId: to?.kind === 'page' ? to.pageId : '', hostId: to?.kind === 'page' ? to.hostId ?? '' : '',
  text: to?.kind === 'message' ? to.text : '', url: to?.kind === 'url' ? to.url : '',
})

export const destinationOf = (d: DraftDestination): unknown =>
  d.kind === 'message' ? { kind: 'message', text: d.text } : d.kind === 'url' ? { kind: 'url', url: d.url } : { kind: 'page', pageId: d.pageId, ...(d.kind === 'person' && { hostId: d.hostId }) }

/** Two event types can have the same name, so it says whose it is. */
const titleOf = (t: RouteTarget) => `${t.title}${t.shared ? '' : ` (${t.hosts[0]?.name ?? 'former member'})`}${t.active ? '' : ', turned off'}`

export function DestinationPicker({ label, value, onChange, targets, error }: { label: string; value: DraftDestination; onChange: (value: DraftDestination) => void; targets: RouteTarget[]; error?: string }) {
  const people = [...new Map(targets.flatMap((t) => t.hosts).map((h) => [h.id, h])).values()].sort((a, b) => a.name.localeCompare(b.name))
  const theirs = targets.filter((t) => t.hosts.some((h) => h.id === value.hostId))
  const set = (patch: Partial<DraftDestination>) => onChange({ ...value, ...patch })
  const wrong = error ? true : undefined
  return (
    <div className="grid grid-cols-1 gap-2">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)]">
        <NativeSelect aria-label={label} value={value.kind} onChange={(ev) => set({ kind: ev.target.value as DraftDestination['kind'], ...(ev.target.value === 'person' && !value.hostId && { pageId: '' }) })}>
          <option value="page">An event type</option>
          {(people.length > 0 || value.kind === 'person') && <option value="person">One person</option>}
          <option value="message">A message</option>
          <option value="url">A web page</option>
        </NativeSelect>
        {value.kind === 'page' && (
          <NativeSelect aria-label="Event type" aria-invalid={wrong} value={value.pageId} onChange={(ev) => set({ pageId: ev.target.value })}>
            <option value="" disabled>{targets.length ? 'Choose an event type' : 'There are no event types yet'}</option>
            {targets.map((t) => <option key={t.id} value={t.id}>{titleOf(t)}</option>)}
          </NativeSelect>
        )}
        {value.kind === 'person' && (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <NativeSelect aria-label="Person" aria-invalid={wrong} value={value.hostId} onChange={(ev) => {
              const has = targets.filter((t) => t.hosts.some((h) => h.id === ev.target.value))
              set({ hostId: ev.target.value, pageId: has.find((t) => t.id === value.pageId)?.id ?? (has.length === 1 ? has[0].id : '') })
            }}>
              <option value="" disabled>Choose a person</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </NativeSelect>
            <NativeSelect aria-label="What guests book with them" aria-invalid={wrong} value={value.pageId} disabled={!value.hostId} onChange={(ev) => set({ pageId: ev.target.value })}>
              <option value="" disabled>Choose an event type</option>
              {theirs.map((t) => <option key={t.id} value={t.id}>{t.title}{t.active ? '' : ', turned off'}</option>)}
            </NativeSelect>
          </div>
        )}
        {value.kind === 'url' && <Input aria-label="Web address" aria-invalid={wrong} inputMode="url" autoCapitalize="none" spellCheck={false} maxLength={500} placeholder="example.com/plans" value={value.url} onChange={(ev) => set({ url: ev.target.value })} />}
        {value.kind === 'message' && <Textarea aria-label="Message" aria-invalid={wrong} rows={2} maxLength={MAX_MESSAGE} placeholder="We don’t have anything to offer you right now, but thanks for getting in touch." value={value.text} onChange={(ev) => set({ text: ev.target.value })} />}
      </div>
      {error && <FieldError>{error}</FieldError>}
    </div>
  )
}
