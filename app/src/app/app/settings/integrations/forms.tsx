'use client'

import { useActionState } from 'react'
import { Choice } from '@/components/ui/choice'
import { NativeSelect } from '@/components/ui/native-select'
import { FormMessage } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { keepChoices } from '@/lib/forms'
import { saveCalendarChoices, type IntegrationState } from './actions'

export function CalendarChoicesForm({ calendars, busy, destination, personal = false }: { personal?: boolean; calendars: { id: string; name: string; primary: boolean; owned: boolean }[]; busy: string[]; destination: string }) {
  const [state, action, pending] = useActionState<IntegrationState, FormData>(saveCalendarChoices, {})
  return (
    <form action={action} onReset={keepChoices} className="grid gap-4">
      <FormMessage state={state} />
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">Check these calendars for conflicts{personal ? '' : ' (for all your businesses)'}</legend>
        {calendars.map((c) => (
          <Choice key={c.id} name="busy" value={c.id} defaultChecked={busy.includes(c.id)}>{c.name}{c.primary && <span className="text-muted-foreground text-xs">(main)</span>}</Choice>
        ))}
      </fieldset>
      <div className="grid gap-1.5 sm:max-w-sm">
        <Label htmlFor="destination">Add bookings to (default)</Label>
        <NativeSelect id="destination" name="destination" defaultValue={destination}>
          {calendars.filter((c) => c.owned).map((c) => <option key={c.id} value={c.id}>{c.name}{c.primary ? ' (main)' : ''}</option>)}
        </NativeSelect>
      </div>
      <Button type="submit" variant="outline" className="justify-self-start" disabled={pending}>{pending ? 'Saving…' : 'Save calendar settings'}</Button>
    </form>
  )
}
