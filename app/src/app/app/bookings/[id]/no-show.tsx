'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { FieldError } from '@/components/ui/field'
import { markNoShow } from '../actions'

/** Says a guest didn't come, or takes it back (D-158). */
export function NoShowButton({ id, name, marked, small = false }: { id: string; name: string; marked: boolean; small?: boolean }) {
  const [message, setMessage] = useState<string>()
  const [pending, start] = useTransition()
  return (
    <div className="grid justify-items-start gap-1.5">
      <Button type="button" variant={small ? 'ghost' : 'outline'} size="sm" disabled={pending} aria-label={marked ? `${name} did come` : `Mark ${name} as a no-show`} onClick={() => start(async () => setMessage((await markNoShow(id, !marked))?.message))}>{marked ? 'Undo' : small ? 'No-show' : 'Mark as a no-show'}</Button>
      {message && <FieldError>{message}</FieldError>}
    </div>
  )
}
