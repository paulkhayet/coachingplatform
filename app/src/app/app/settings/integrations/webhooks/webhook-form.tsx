'use client'

import { useActionState, useEffect, useState } from 'react'
import { Pencil, Plus } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Choice } from '@/components/ui/choice'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { FieldError, TextField } from '@/components/ui/field'
import type { WebhookEvent } from '@/db/schema'
import { EVENTS } from '@/lib/webhooks/words'
import { changeWebhook, createWebhook, type WebhookState } from './actions'

function WebhookForm({ id, before = { url: '', events: EVENTS.map((e) => e.event) }, onDone }: { id: string | null; before?: { url: string; events: WebhookEvent[] }; onDone?: () => void }) {
  const [state, action, pending] = useActionState<WebhookState, FormData>(id ? changeWebhook.bind(null, id) : createWebhook, {})
  const [url, setUrl] = useState(before.url)
  const [events, setEvents] = useState<WebhookEvent[]>(before.events)
  const e = state.errors ?? {}
  useEffect(() => { if (state.ok) onDone?.() }, [state, onDone])
  return (
    <form action={action} className="grid grid-cols-1 gap-5" noValidate>
      <TextField id="url" label="Address" type="url" inputMode="url" value={url} onChange={(ev) => setUrl(ev.target.value)} error={e.url} hint="Your software gives you this. We send each booking there." placeholder="https://example.com/bookings" autoComplete="off" spellCheck={false} maxLength={2000} />
      <fieldset className="grid gap-3">
        <legend className="mb-3 text-sm font-medium">Tell it when a booking is</legend>
        {EVENTS.map(({ event, label, hint }) => (
          <Choice key={event} name="events" value={event} hint={hint} checked={events.includes(event)} onChange={(ev) => setEvents((now) => (ev.target.checked ? [...now, event] : now.filter((o) => o !== event)))}>{label}</Choice>
        ))}
        {e.events && <FieldError role="alert">{e.events}</FieldError>}
      </fieldset>
      {state.message && <Alert variant="destructive"><AlertDescription>{state.message}</AlertDescription></Alert>}
      <div className="flex justify-end gap-2">
        <DialogClose asChild><Button type="button" variant="outline" disabled={pending}>Cancel</Button></DialogClose>
        <Button type="submit" disabled={pending}>{pending ? 'Saving…' : id ? 'Save' : 'Add webhook'}</Button>
      </div>
    </form>
  )
}

export function NewWebhook() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button type="button" onClick={() => setOpen(true)}><Plus aria-hidden="true" /> Add webhook</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <div className="grid gap-1.5">
            <DialogTitle>Add a webhook</DialogTitle>
            <DialogDescription>We’ll send bookings to your software as they happen.</DialogDescription>
          </div>
          <WebhookForm id={null} />
        </DialogContent>
      </Dialog>
    </>
  )
}

export function EditWebhook({ id, before }: { id: string; before: { url: string; events: WebhookEvent[] } }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}><Pencil aria-hidden="true" /> Edit</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <div className="grid gap-1.5">
            <DialogTitle>Edit webhook</DialogTitle>
            <DialogDescription>The signing secret stays the same.</DialogDescription>
          </div>
          <WebhookForm id={id} before={before} onDone={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </>
  )
}
