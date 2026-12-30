'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { Archive, ArchiveRestore, CirclePause, Copy, LoaderCircle, Mail, MoreHorizontal } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { archiveBookingPage, duplicateBookingPage, restoreBookingPage, turnOffBookingPage, turnOnBookingPage } from './actions'

type Action = (id: string) => Promise<{ message?: string }>

/** Runs an action that either moves to another page or comes back with why it couldn't. */
function useAction(id: string) {
  const [message, setMessage] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const run = (action: Action) => start(async () => {
    setMessage(null)
    const result = await action(id)
    if (result?.message) setMessage(result.message)
  })
  return { message, pending, run }
}

const Problem = ({ children }: { children: string | null }) => <p role="alert" className="text-destructive basis-full text-xs empty:hidden">{children}</p>

/** Duplicate, turn off and archive, behind a "More" button (D-082). */
export function PageMenu({ id, title, on }: { id: string; title: string; on: boolean }) {
  const { message, pending, run } = useAction(id)
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" disabled={pending} aria-busy={pending} aria-label={`More for ${title}`}>{pending ? <LoaderCircle className="animate-spin" /> : <MoreHorizontal />}</Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {on && <DropdownMenuItem asChild><Link href={`/app/booking-pages/times?type=${id}`}><Mail /> Times for an email</Link></DropdownMenuItem>}
          <DropdownMenuItem onSelect={() => run(duplicateBookingPage)}><Copy /> Duplicate</DropdownMenuItem>
          {on && <DropdownMenuItem onSelect={() => run(turnOffBookingPage)}><CirclePause /> Turn off</DropdownMenuItem>}
          <DropdownMenuItem onSelect={() => run(archiveBookingPage)}><Archive /> Archive</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Problem>{message}</Problem>
    </>
  )
}

/** For an event type that's off, where the button to copy its link would be (D-129). */
export function TurnOnButton({ id, title }: { id: string; title: string }) {
  const { message, pending, run } = useAction(id)
  return (
    <>
      <Button variant="outline" size="sm" disabled={pending} onClick={() => run(turnOnBookingPage)} aria-label={`Turn on ${title}`}>{pending ? 'Turning on…' : 'Turn on'}</Button>
      <Problem>{message}</Problem>
    </>
  )
}

export function RestoreButton({ id, title }: { id: string; title: string }) {
  const { message, pending, run } = useAction(id)
  return (
    <>
      <Button variant="outline" size="sm" disabled={pending} onClick={() => run(restoreBookingPage)} aria-label={`Restore ${title}`}><ArchiveRestore aria-hidden="true" /> {pending ? 'Restoring…' : 'Restore'}</Button>
      <Problem>{message}</Problem>
    </>
  )
}
