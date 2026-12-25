'use client'

import { useActionState, useState } from 'react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import type { HostChangeState } from '../actions'
import { NoteField } from '@/components/booking/note-field'

/** Cancelling takes two steps, with room to tell the guest why (D-082). `group`: it's a whole group session, with this many coming (D-102). `hosts`: whoever else is hosting it, who we email too (D-109). */
export function CancelForm({ action, guestName, refund, group, hosts }: { group?: number; hosts: string[]; action: (prev: HostChangeState, formData: FormData) => Promise<HostChangeState>; guestName: string; refund: string | null }) {
  const [state, formAction, pending] = useActionState<HostChangeState, FormData>(action, {})
  const [open, setOpen] = useState(false)
  if (!open) return <Button type="button" variant="outline" className="justify-self-start" onClick={() => setOpen(true)}>{group === undefined ? 'Cancel this booking' : 'Cancel the whole session'}</Button>
  return (
    <form action={formAction} className="grid gap-3">
      <p className="text-sm">
        {group === undefined
          ? <>{guestName} will get an email saying this is cancelled.{refund ? ` They’ll be refunded ${refund} in full.` : ''}</>
          : <>{group === 1 ? 'The one guest who’s coming will get an email saying this is cancelled.' : `All ${group} guests will get an email saying this is cancelled.`}{refund ? ' Everyone who paid is refunded in full.' : ''}</>}
        {hosts.length > 0 && ` We’ll email ${new Intl.ListFormat('en').format(hosts)} too.`}
      </p>
      <div className="grid gap-1.5">
        <Label htmlFor="cancel-note">Message to {group === undefined ? guestName : 'everyone'} <span className="text-muted-foreground font-normal">(optional)</span></Label>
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
