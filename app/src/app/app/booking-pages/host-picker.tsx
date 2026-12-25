import { useState } from 'react'
import { Choice } from '@/components/ui/choice'
import { FieldError, Hint } from '@/components/ui/field'
import { NativeSelect } from '@/components/ui/native-select'

type HostMode = 'one' | 'shared' | 'everyone'

/** Who takes the page's calls (D-061, D-095): shown to owners and administrators only. */
export interface HostChoice {
  options: { id: string; name: string }[]
  mode: HostMode
  hostId: string
  pool: string[]
  businessName: string
}

export function HostPicker({ choice, values, error }: { choice: HostChoice; values?: Record<string, string>; error?: string }) {
  const [mode, setMode] = useState<HostMode>((values?.hostMode as HostMode | undefined) ?? choice.mode)
  const [pool, setPool] = useState<string[]>(values?.poolHost !== undefined ? values.poolHost.split(',').filter(Boolean) : choice.pool)
  const hostId = values?.hostMembershipId || choice.hostId || choice.options[0]?.id || ''
  const people = (explanation: string) => (
    <div className="ml-6.5 grid gap-2.5 pb-1">
      <Hint>{explanation}</Hint>
      <div className="flex flex-wrap gap-x-5 gap-y-2.5">
        {choice.options.map((o) => (
          <Choice key={o.id} name="poolHost" value={o.id} checked={pool.includes(o.id)} onChange={(ev) => setPool(ev.target.checked ? [...pool, o.id] : pool.filter((x) => x !== o.id))}>{o.name}</Choice>
        ))}
      </div>
    </div>
  )
  return (
    <fieldset className="grid gap-2.5">
      <legend className="mb-2.5 text-sm leading-none font-medium">Who hosts?</legend>
      <input type="hidden" name="hostMode" value={mode} />
      <Choice type="radio" checked={mode === 'one'} onChange={() => setMode('one')}>One person</Choice>
      {mode === 'one' && (
        <NativeSelect name="hostMembershipId" defaultValue={hostId} aria-label="Host" className="ml-6.5 w-[calc(100%-1.625rem)] max-w-xs">
          {choice.options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </NativeSelect>
      )}
      <Choice type="radio" checked={mode === 'shared'} onChange={() => setMode('shared')}>Whoever’s free from a group</Choice>
      {mode === 'shared' && people('Guests see every time at least one of these people is free. Each booking goes to someone who is, shared out evenly, and stays with them if it’s moved.')}
      <Choice type="radio" checked={mode === 'everyone'} onChange={() => setMode('everyone')}>Several people together</Choice>
      {mode === 'everyone' && people('Guests only see times when all of these people are free. Each booking goes on everyone’s schedule.')}
      {choice.options.length <= 1 && <Hint>Only people who take bookings can host. Invite others from Team.</Hint>}
      {error && <FieldError>{error}</FieldError>}
    </fieldset>
  )
}
