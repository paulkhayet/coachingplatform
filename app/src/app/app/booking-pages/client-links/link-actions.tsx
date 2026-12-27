'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { CalendarSearch, CircleOff, LoaderCircle, Mail, MoreHorizontal, Pencil } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { emailClientLink, turnOffClientLink, turnOnClientLink, type ClientLinkState } from './actions'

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

/** What else can be done with a client's link, behind a "More" button. `here` is for its own page. */
export function ClientLinkMenu({ id, name, email, canEmail, here = false }: { id: string; name: string; email: string; canEmail: boolean; here?: boolean }) {
  const { state, pending, run } = useAction()
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" disabled={pending} aria-busy={pending} aria-label={`More for ${name}`}>{pending ? <LoaderCircle className="animate-spin" /> : <MoreHorizontal />}</Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {!here && <DropdownMenuItem asChild><Link href={`/app/booking-pages/client-links/${id}`}><Pencil /> Edit</Link></DropdownMenuItem>}
          <DropdownMenuItem asChild><Link href={`/app/bookings?q=${encodeURIComponent(email)}`}><CalendarSearch /> See bookings</Link></DropdownMenuItem>
          {canEmail && <DropdownMenuItem onSelect={() => run(() => emailClientLink(id))}><Mail /> Email it again</DropdownMenuItem>}
          <DropdownMenuItem onSelect={() => run(() => turnOffClientLink(id))}><CircleOff /> Turn off</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Answer state={state} />
    </>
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
