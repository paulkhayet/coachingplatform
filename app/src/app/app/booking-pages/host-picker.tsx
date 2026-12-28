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

/** What's picked right now. */
export type HostPick = Pick<HostChoice, 'mode' | 'hostId' | 'pool'>

export const firstPick = ({ mode, hostId, pool, options }: HostChoice): HostPick => ({ mode, hostId: hostId || options[0]?.id || '', pool })

/** Who a guest's emails would name. From a group it's whoever takes the booking, so the first of them stands in. */
export function pickedNames({ options }: HostChoice, { mode, hostId, pool }: HostPick) {
  const names = options.filter((o) => (mode === 'one' ? o.id === hostId : pool.includes(o.id))).map((o) => o.name)
  return new Intl.ListFormat('en', { type: 'conjunction' }).format(mode === 'everyone' ? names : names.slice(0, 1))
}

export function HostPicker({ choice, pick: { mode, hostId, pool }, onPick, error }: { choice: HostChoice; pick: HostPick; onPick: (change: Partial<HostPick>) => void; error?: string }) {
  const people = (explanation: string) => (
    <div className="ml-6.5 grid gap-2.5 pb-1">
      <Hint>{explanation}</Hint>
      <div className="flex flex-wrap gap-x-5 gap-y-2.5">
        {choice.options.map((o) => (
          <Choice key={o.id} name="poolHost" value={o.id} checked={pool.includes(o.id)} onChange={(ev) => onPick({ pool: ev.target.checked ? [...pool, o.id] : pool.filter((x) => x !== o.id) })}>{o.name}</Choice>
        ))}
      </div>
    </div>
  )
  return (
    <fieldset className="grid gap-2.5">
      <legend className="mb-2.5 text-sm leading-none font-medium">Who hosts?</legend>
      <input type="hidden" name="hostMode" value={mode} />
      <Choice type="radio" checked={mode === 'one'} onChange={() => onPick({ mode: 'one' })}>One person</Choice>
      {mode === 'one' && (
        <NativeSelect name="hostMembershipId" value={hostId} onChange={(ev) => onPick({ hostId: ev.target.value })} aria-label="Host" className="ml-6.5 w-[calc(100%-1.625rem)] max-w-xs">
          {choice.options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </NativeSelect>
      )}
      <Choice type="radio" checked={mode === 'shared'} onChange={() => onPick({ mode: 'shared' })}>Whoever’s free from a group</Choice>
      {mode === 'shared' && people('Guests see every time at least one of these people is free. Each booking goes to someone who is, shared out evenly, and stays with them if it’s moved.')}
      <Choice type="radio" checked={mode === 'everyone'} onChange={() => onPick({ mode: 'everyone' })}>Several people together</Choice>
      {mode === 'everyone' && people('Guests only see times when all of these people are free. Each booking goes on everyone’s schedule.')}
      {choice.options.length <= 1 && <Hint>Only people who take bookings can host. Invite others from Team.</Hint>}
      {error && <FieldError>{error}</FieldError>}
    </fieldset>
  )
}
