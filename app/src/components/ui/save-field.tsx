'use client'

import { useActionState, useState } from 'react'
import { Button } from './button'
import { FieldError, Hint } from './field'
import { FormMessage } from './alert'
import { Input } from './input'
import { Label } from './label'
import { cn } from '@/lib/utils'

type State = { ok?: boolean; message?: string }

/** One setting on its own, with Save beside it once there's something to save. */
export function SaveField({ id, name, label, value: saved, save, clean = (typed) => typed, hint, changedHint, ...props }: Omit<React.ComponentProps<typeof Input>, 'value' | 'onChange' | 'id' | 'name'> & {
  id: string
  name: string
  label: string
  value: string
  save: (state: State, form: FormData) => Promise<State>
  /** Turns what's typed into what can be saved. */
  clean?: (typed: string) => string
  hint?: string
  /** Shown instead, while it's different from what's saved. */
  changedHint?: string
}) {
  const [state, action, pending] = useActionState(save, {})
  const [value, setValue] = useState(saved)
  // Once it's saved, show what was kept, in case that's tidier than what was typed.
  const [shown, setShown] = useState(saved)
  if (shown !== saved) {
    setShown(saved)
    setValue(saved)
  }
  const changed = value !== saved
  const note = changed ? changedHint : hint
  return (
    <form action={action} className="grid min-w-0 grid-cols-1 gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex gap-2 max-sm:flex-col">
        <Input id={id} name={name} value={value} onChange={(event) => setValue(clean(event.target.value))} aria-describedby={`${id}-note`} aria-invalid={!pending && state.message && !state.ok ? true : undefined} {...props} />
        {/* A phone needs the width for what's typed, so there it only shows up when it's needed. */}
        <Button type="submit" variant={changed ? 'default' : 'outline'} disabled={pending || !changed} className={cn('max-sm:self-start', !changed && 'max-sm:hidden')}>{pending ? 'Saving…' : 'Save'}</Button>
      </div>
      <div id={`${id}-note`} className="empty:hidden">
        {!pending && state.message ? (state.ok ? !changed && <FormMessage state={state} /> : <FieldError role="alert">{state.message}</FieldError>) : note && <Hint>{note}</Hint>}
      </div>
    </form>
  )
}
