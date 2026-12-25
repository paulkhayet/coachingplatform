'use client'

import { useActionState } from 'react'
import { CircleCheck } from 'lucide-react'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Field, TextField } from '@/components/ui/field'
import { sendContactRequest, type ContactState } from './actions'
import { TEAM_SIZES, isTeamPlan } from './sizes'

export function ContactForm({ plan }: { plan: string }) {
  const [state, action, pending] = useActionState<ContactState, FormData>(sendContactRequest, {})
  if (state.ok) {
    return (
      <div className="grid justify-items-center gap-3 py-4 text-center">
        <CircleCheck className="text-success size-10" />
        <p className="text-lg font-semibold">Thanks{state.values?.name ? `, ${state.values.name.split(' ')[0]}` : ''}.</p>
        <p className="text-muted-foreground text-sm">We got your message and will reply{state.values?.email ? ` to ${state.values.email}` : ''}.</p>
      </div>
    )
  }
  const team = isTeamPlan(plan)
  const e = state.errors ?? {}
  const v = state.values ?? {}
  return (
    <form action={action} className="grid grid-cols-1 gap-5" noValidate>
      {state.message && <Alert variant="destructive"><AlertDescription>{state.message}</AlertDescription></Alert>}
      <input type="hidden" name="plan" value={plan} />
      {/* Hidden from people; bots that fill every field are ignored. */}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
      <TextField id="name" label="Your name" autoComplete="name" defaultValue={v.name} error={e.name} />
      <TextField id="email" label={team ? 'Work email' : 'Email'} type="email" autoComplete="email" defaultValue={v.email} error={e.email} />
      {team && (
        <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_10rem] sm:gap-4">
          <TextField id="organization" label="Organization" autoComplete="organization" defaultValue={v.organization} error={e.organization} />
          <Field id="teamSize" label="Team size" error={e.teamSize}>
            <NativeSelect id="teamSize" name="teamSize" defaultValue={v.teamSize ?? ''} aria-invalid={e.teamSize ? true : undefined}>
              <option value="" disabled>Choose…</option>
              {TEAM_SIZES.map((s) => <option key={s} value={s}>{s} people</option>)}
            </NativeSelect>
          </Field>
        </div>
      )}
      <Field id="message" label={team ? 'What would you like to know?' : 'Your message'} optional={team} error={e.message}>
        <Textarea id="message" name="message" rows={5} maxLength={4000} defaultValue={v.message} aria-invalid={e.message ? true : undefined} aria-describedby={e.message ? 'message-note' : undefined} />
      </Field>
      <Button type="submit" disabled={pending}>{pending ? 'Sending…' : 'Send'}</Button>
    </form>
  )
}
