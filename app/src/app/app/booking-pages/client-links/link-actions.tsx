'use client'

import Link from 'next/link'
import { useActionState, useEffect, useState, useTransition } from 'react'
import { CalendarSearch, CircleOff, Hash, LoaderCircle, Mail, MoreHorizontal } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { TextField } from '@/components/ui/field'
import { MAX_SESSIONS, sessionsText } from '@/lib/booking/sessions-left'
import { cn } from '@/lib/utils'
import { changeSessions, emailClientLink, turnOffClientLink, turnOnClientLink, type ClientLinkState } from './actions'

function useAction() {
  const [state, setState] = useState<ClientLinkState>({})
  const [pending, start] = useTransition()
  const run = (action: () => Promise<ClientLinkState>) => start(async () => {
    setState({})
    setState(await action())
  })
  return { state, pending, run }
}

const Answer = ({ state }: { state: ClientLinkState }) => <p role={state.ok ? 'status' : 'alert'} className={cn('basis-full text-xs empty:hidden', state.ok ? 'text-success' : 'text-destructive')}>{state.message}</p>

/** What else can be done with a client's link, behind a "More" button. */
export function ClientLinkMenu({ id, name, email, total, used, canEmail }: { id: string; name: string; email: string; total: number; used: number; canEmail: boolean }) {
  const { state, pending, run } = useAction()
  const [changing, setChanging] = useState(false)
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" disabled={pending} aria-busy={pending} aria-label={`More for ${name}`}>{pending ? <LoaderCircle className="animate-spin" /> : <MoreHorizontal />}</Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem asChild><Link href={`/app/bookings?q=${encodeURIComponent(email)}`}><CalendarSearch /> See bookings</Link></DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setChanging(true)}><Hash /> Change the number</DropdownMenuItem>
          {canEmail && <DropdownMenuItem onSelect={() => run(() => emailClientLink(id))}><Mail /> Email it again</DropdownMenuItem>}
          <DropdownMenuItem onSelect={() => run(() => turnOffClientLink(id))}><CircleOff /> Turn off</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={changing} onOpenChange={setChanging}>
        <DialogContent>
          <div className="grid gap-1.5">
            <DialogTitle>Sessions for {name}</DialogTitle>
            <DialogDescription>{used ? `They’ve booked ${sessionsText(used)} so far.` : 'They haven’t booked any yet.'} A session they cancel goes back to them. If it was too late and should still count, take one off here.</DialogDescription>
          </div>
          <SessionsForm id={id} total={total} onDone={() => setChanging(false)} />
        </DialogContent>
      </Dialog>
      <Answer state={state} />
    </>
  )
}

function SessionsForm({ id, total, onDone }: { id: string; total: number; onDone: () => void }) {
  const [state, action, pending] = useActionState(changeSessions.bind(null, id), {})
  useEffect(() => {
    if (state.ok) onDone()
    // Only when there's a new answer.
  }, [state])
  return (
    <form action={action} className="grid gap-5" noValidate>
      {state.message && <Alert variant="destructive"><AlertDescription>{state.message}</AlertDescription></Alert>}
      <TextField id="sessions" label="Sessions in all" type="number" min={1} max={MAX_SESSIONS} defaultValue={state.values?.sessions ?? total} error={state.errors?.sessions} fieldClassName="max-w-40" autoFocus />
      <div className="flex justify-end gap-2">
        <DialogClose asChild><Button type="button" variant="outline">Cancel</Button></DialogClose>
        <Button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save'}</Button>
      </div>
    </form>
  )
}

export function TurnOnAgain({ id, name }: { id: string; name: string }) {
  const { state, pending, run } = useAction()
  return (
    <>
      <Button variant="outline" size="sm" disabled={pending} onClick={() => run(() => turnOnClientLink(id))} aria-label={`Turn on the link for ${name} again`}>{pending ? 'Turning on…' : 'Turn on again'}</Button>
      <Answer state={state} />
    </>
  )
}
