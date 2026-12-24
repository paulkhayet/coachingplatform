'use client'

import { useActionState, useState } from 'react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import type { CancelState } from '../actions'

/** Cancelling takes two steps, with room to tell the guest why (D-082). */
export function CancelForm({ action, guestName, refund }: { action: (prev: CancelState, formData: FormData) => Promise<CancelState>; guestName: string; refund: string | null }) {
  const [state, formAction, pending] = useActionState<CancelState, FormData>(action, {})
  const [open, setOpen] = useState(false)
  if (!open) return <Button type="button" variant="outline" className="justify-self-start" onClick={() => setOpen(true)}>Cancel this booking</Button>
  return (
    <form action={formAction} className="grid gap-3">
      <p className="text-sm">{guestName} will get an email saying this is cancelled.{refund ? ` They’ll be refunded ${refund} in full.` : ''}</p>
      <div className="grid gap-1.5">
        <Label htmlFor="cancel-note">Message to {guestName} <span className="text-muted-foreground font-normal">(optional)</span></Label>
        <textarea id="cancel-note" name="note" rows={3} maxLength={500} defaultValue={state.note} placeholder="Something came up. Could you pick another time?"
          className="border-input dark:bg-input/30 focus-visible:border-ring focus-visible:ring-ring/50 w-full rounded-md border bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:ring-[3px]" />
      </div>
      {state.message && <Alert variant="destructive"><AlertDescription>{state.message}</AlertDescription></Alert>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="destructive" disabled={pending}>{pending ? 'Cancelling…' : refund ? 'Cancel and refund' : 'Yes, cancel it'}</Button>
        <Button type="button" variant="ghost" disabled={pending} onClick={() => setOpen(false)}>Keep it</Button>
      </div>
    </form>
  )
}
