'use client'

import { useActionState, useEffect, useState } from 'react'
import { Pencil, Plus } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Field, TextField } from '@/components/ui/field'
import { Textarea } from '@/components/ui/textarea'
import { saveLink, type LinkState } from './actions'

export interface LinkValues { title: string; price: string; description: string }

function LinkForm({ id, before = { title: '', price: '', description: '' }, onDone }: { id: string | null; before?: LinkValues; onDone: () => void }) {
  const [state, action, pending] = useActionState<LinkState, FormData>(saveLink.bind(null, id), {})
  const [v, setV] = useState(before)
  const set = (change: Partial<LinkValues>) => setV((now) => ({ ...now, ...change }))
  const e = state.errors ?? {}
  useEffect(() => { if (state.ok) onDone() }, [state, onDone])
  return (
    <form action={action} className="grid gap-5" noValidate>
      <TextField id="title" label="What it’s for" value={v.title} onChange={(ev) => set({ title: ev.target.value })} error={e.title} placeholder="Workshop materials" maxLength={80} />
      <TextField id="price" label="Amount" inputMode="decimal" before="$" value={v.price} onChange={(ev) => set({ price: ev.target.value })} error={e.price} placeholder="120" hint="In US dollars. Everyone who opens the link pays this." maxLength={12} />
      <Field id="description" label="Details" optional error={e.description}>
        <Textarea id="description" name="description" rows={3} maxLength={1000} value={v.description} onChange={(ev) => set({ description: ev.target.value })} placeholder="Anything they should know before they pay." aria-invalid={!!e.description || undefined} />
      </Field>
      {state.message && <Alert variant="destructive"><AlertDescription>{state.message}</AlertDescription></Alert>}
      <div className="flex justify-end gap-2">
        <DialogClose asChild><Button type="button" variant="outline" disabled={pending}>Cancel</Button></DialogClose>
        <Button type="submit" disabled={pending}>{pending ? 'Saving…' : id ? 'Save' : 'Create link'}</Button>
      </div>
    </form>
  )
}

export function NewLink({ quiet }: { /** On an empty list, under the main one. */ quiet?: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button type="button" variant={quiet ? 'outline' : 'default'} onClick={() => setOpen(true)}><Plus aria-hidden="true" /> New payment link</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <div className="grid gap-1.5">
            <DialogTitle>New payment link</DialogTitle>
            <DialogDescription>Anyone with the link can pay, as many times as they like.</DialogDescription>
          </div>
          <LinkForm id={null} onDone={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </>
  )
}

export function EditLink({ id, values, paid }: { id: string; values: LinkValues; paid: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}><Pencil aria-hidden="true" /> Edit</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <div className="grid gap-1.5">
            <DialogTitle>Edit payment link</DialogTitle>
            <DialogDescription>{paid ? 'What people have already paid stays the same.' : 'Its link stays the same.'}</DialogDescription>
          </div>
          <LinkForm id={id} before={values} onDone={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </>
  )
}
