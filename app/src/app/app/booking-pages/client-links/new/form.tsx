'use client'

import { useActionState, useEffect, useRef, useState } from 'react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Choice } from '@/components/ui/choice'
import { Field, Hint, TextField } from '@/components/ui/field'
import { NativeSelect } from '@/components/ui/native-select'
import { MAX_SESSIONS } from '@/lib/booking/sessions-left'
import { keepChoices } from '@/lib/forms'
import { createClientLink, type ClientLinkState } from '../actions'

export function ClientLinkForm({ types }: { types: { id: string; title: string; lengths: number[] }[] }) {
  const [state, action, pending] = useActionState<ClientLinkState, FormData>(createClientLink, {})
  const [typeId, setTypeId] = useState(types[0].id)
  const [send, setSend] = useState(true)
  const type = types.find((t) => t.id === typeId) ?? types[0]
  const e = state.errors ?? {}
  const v = state.values ?? {}
  // After a mistake, go to the first field that needs another look.
  const form = useRef<HTMLFormElement>(null)
  useEffect(() => {
    if (state.errors) form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }, [state])
  return (
    <form ref={form} action={action} onReset={keepChoices} className="grid gap-5" noValidate>
      {state.message && <Alert variant="destructive"><AlertDescription>{state.message}</AlertDescription></Alert>}
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="type" label="What they’re booking" error={e.type} className={type.lengths.length > 1 ? undefined : 'sm:col-span-2'}>
          <NativeSelect id="type" name="type" value={type.id} onChange={(ev) => setTypeId(ev.target.value)} aria-invalid={e.type ? true : undefined}>
            {types.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
          </NativeSelect>
        </Field>
        {type.lengths.length > 1 && (
          <Field id="minutes" label="Length" error={e.minutes}>
            <NativeSelect key={type.id} id="minutes" name="minutes" aria-invalid={e.minutes ? true : undefined}>
              {type.lengths.map((m) => <option key={m} value={m}>{m} minutes</option>)}
            </NativeSelect>
          </Field>
        )}
        <TextField id="name" label="Client’s name" autoComplete="off" maxLength={120} defaultValue={v.name} error={e.name} />
        <TextField id="email" label="Client’s email" type="email" autoComplete="off" defaultValue={v.email} error={e.email} />
      </div>
      <TextField id="sessions" label="How many sessions" type="number" min={1} max={MAX_SESSIONS} placeholder="8" defaultValue={v.sessions} error={e.sessions} fieldClassName="max-w-40" />
      <Hint className="-mt-1 text-sm">You collect the payment yourself. Booking with this link is always free, even if the event type has a price.</Hint>
      <Choice name="send" checked={send} onChange={(ev) => setSend(ev.target.checked)} hint="You’ll get the link to copy either way.">Email it to them</Choice>
      <Button type="submit" className="sm:justify-self-start" disabled={pending}>{pending ? 'Making the link…' : send ? 'Create and email it' : 'Create the link'}</Button>
    </form>
  )
}
