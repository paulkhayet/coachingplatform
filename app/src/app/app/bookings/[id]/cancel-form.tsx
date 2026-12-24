'use client'

import { useActionState, useState } from 'react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import type { HostChangeState } from '../actions'
import { NoteField } from './note-field'

/** Cancelling takes two steps, with room to tell the guest why (D-082). */
export function CancelForm({ action, guestName, refund }: { action: (prev: HostChangeState, formData: FormData) => Promise<HostChangeState>; guestName: string; refund: string | null }) {
  const [state, formAction, pending] = useActionState<HostChangeState, FormData>(action, {})
  const [open, setOpen] = useState(false)
  if (!open) return <Button type="button" variant="outline" className="justify-self-start" onClick={() => setOpen(true)}>Cancel this booking</Button>
  return (
    <form action={formAction} className="grid gap-3">
      <p className="text-sm">{guestName} will get an email saying this is cancelled.{refund ? ` They’ll be refunded ${refund} in full.` : ''}</p>
      <div className="grid gap-1.5">
        <Label htmlFor="cancel-note">Message to {guestName} <span className="text-muted-foreground font-normal">(optional)</span></Label>
        <NoteField id="cancel-note" defaultValue={state.note} placeholder="Something came up. Could you pick another time?" />
      </div>
      {state.message && <Alert variant="destructive"><AlertDescription>{state.message}</AlertDescription></Alert>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="destructive" disabled={pending}>{pending ? 'Cancelling…' : refund ? 'Cancel and refund' : 'Yes, cancel it'}</Button>
        <Button type="button" variant="ghost" disabled={pending} onClick={() => setOpen(false)}>Keep it</Button>
      </div>
    </form>
  )
}
