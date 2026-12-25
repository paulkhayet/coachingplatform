'use client'

import { useActionState, useState } from 'react'
import { NoteField } from '@/components/booking/note-field'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'

export interface AnswerState {
  message?: string
  note?: string
}

type Answer = (prev: AnswerState, formData: FormData) => Promise<AnswerState>

/** Accept or decline a guest's request (D-105), in the app or from the email. `price` is what they pay once accepted. */
export function AnswerRequest({ accept, decline, guestName, price, wide = false }: { accept: Answer; decline: Answer; guestName: string; price?: string; /** Two buttons across the whole width. */ wide?: boolean }) {
  const [accepted, acceptAction, accepting] = useActionState<AnswerState, FormData>(accept, {})
  const [declined, declineAction, declining] = useActionState<AnswerState, FormData>(decline, {})
  const [open, setOpen] = useState(false)
  if (open) {
    return (
      <form action={declineAction} className="grid grid-cols-1 gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="decline-note">Message to {guestName} <span className="text-muted-foreground font-normal">(optional)</span></Label>
          <NoteField id="decline-note" defaultValue={declined.note} placeholder="I can’t do this time. Could you pick another day?" />
        </div>
        {declined.message && <Alert variant="destructive"><AlertDescription>{declined.message}</AlertDescription></Alert>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="destructive" disabled={declining}>{declining ? 'Declining…' : 'Decline request'}</Button>
          <Button type="button" variant="ghost" disabled={declining} onClick={() => setOpen(false)}>Back</Button>
        </div>
      </form>
    )
  }
  return (
    <form action={acceptAction} className="grid grid-cols-1 gap-3">
      {price && <p className="text-sm">If you accept, {guestName} is asked to pay {price}. It’s booked once they do.</p>}
      {accepted.message && <Alert variant="destructive"><AlertDescription>{accepted.message}</AlertDescription></Alert>}
      <div className={wide ? 'grid grid-cols-2 gap-2' : 'flex flex-wrap gap-2'}>
        <Button type="submit" size={wide ? 'lg' : undefined} disabled={accepting}>{accepting ? 'Accepting…' : 'Accept'}</Button>
        <Button type="button" variant="outline" size={wide ? 'lg' : undefined} disabled={accepting} onClick={() => setOpen(true)}>Decline</Button>
      </div>
    </form>
  )
}
