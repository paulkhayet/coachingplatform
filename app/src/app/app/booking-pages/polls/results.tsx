'use client'

import { useActionState, useState, useTransition } from 'react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Choice } from '@/components/ui/choice'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { removePoll, type PollState } from './actions'

interface Person { id: string; name: string }

/** Asks who's coming before a poll's time is booked. Everyone who can make it is ticked already. */
export function BookTime({ action, when, can, cannot, best }: { action: (prev: PollState, formData: FormData) => Promise<PollState>; when: string; can: Person[]; cannot: Person[]; best: boolean }) {
  const [state, formAction, pending] = useActionState<PollState, FormData>(action, {})
  const [open, setOpen] = useState(false)
  const [who, setWho] = useState<ReadonlySet<string>>(new Set())
  const toggle = (id: string) => setWho((all) => new Set(all.has(id) ? [...all].filter((x) => x !== id) : [...all, id]))
  const person = (p: Person) => <Choice key={p.id} name="who" value={p.id} checked={who.has(p.id)} onChange={() => toggle(p.id)}>{p.name}</Choice>
  return (
    <>
      <Button type="button" size="sm" variant={best ? 'default' : 'outline'} aria-label={`Book ${when}`} onClick={() => { setWho(new Set(can.map((p) => p.id))); setOpen(true) }}>Book</Button>
      <Dialog open={open} onOpenChange={(on) => !pending && setOpen(on)}>
        <DialogContent>
          <div className="grid gap-1.5">
            <DialogTitle>Book {when}?</DialogTitle>
            <DialogDescription>We’ll email everyone you tick the confirmation, with a link to cancel if they can’t come. Nobody else is told.</DialogDescription>
          </div>
          <form action={formAction} className="grid gap-5">
            <fieldset className="grid gap-2.5">
              <legend className="mb-2.5 text-sm font-medium">{can.length ? 'They can make it' : 'Nobody said they can make it'}</legend>
              {can.map(person)}
            </fieldset>
            {cannot.length > 0 && (
              <fieldset className="grid gap-2.5 border-t pt-4">
                <legend className="float-left mb-2.5 text-sm font-medium">They didn’t pick this time</legend>
                {cannot.map(person)}
              </fieldset>
            )}
            {state.message && <Alert variant="destructive"><AlertDescription>{state.message}</AlertDescription></Alert>}
            <div className="flex justify-end gap-2">
              <DialogClose asChild><Button type="button" variant="outline" disabled={pending}>Not yet</Button></DialogClose>
              <Button type="submit" disabled={pending || who.size === 0}>{pending ? 'Booking…' : `Book for ${who.size} ${who.size === 1 ? 'person' : 'people'}`}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}

export function DeletePoll({ id, answers }: { id: string; answers: number }) {
  const [asking, setAsking] = useState(false)
  const [message, setMessage] = useState<string>()
  const [pending, start] = useTransition()
  if (!asking) return <Button type="button" variant="outline" className="justify-self-start" onClick={() => setAsking(true)}>Delete poll</Button>
  return (
    <div role="group" aria-label="Delete poll" className="bg-card grid gap-3 rounded-xl border p-4">
      <p className="text-sm">Delete this poll? Its link stops working{answers ? ', and the answers are deleted too' : ''}. Nobody is told.</p>
      {message && <p role="alert" className="text-destructive text-sm">{message}</p>}
      <div className="flex gap-2">
        <Button type="button" variant="destructive" disabled={pending} onClick={() => start(async () => setMessage((await removePoll(id))?.message))}>{pending ? 'Deleting…' : 'Delete'}</Button>
        <Button type="button" variant="outline" disabled={pending} onClick={() => setAsking(false)}>Keep it</Button>
      </div>
    </div>
  )
}
