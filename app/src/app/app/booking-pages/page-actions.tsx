'use client'

import { useState, useTransition } from 'react'
import { Archive, ArchiveRestore, Copy, LoaderCircle, MoreHorizontal } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { archiveBookingPage, duplicateBookingPage, restoreBookingPage } from './actions'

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

/** Duplicate and archive, behind a "More" button (D-082). */
export function PageMenu({ id, title }: { id: string; title: string }) {
  const { message, pending, run } = useAction(id)
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" disabled={pending} aria-busy={pending} aria-label={`More for ${title}`}>{pending ? <LoaderCircle className="animate-spin" /> : <MoreHorizontal />}</Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => run(duplicateBookingPage)}><Copy /> Duplicate</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => run(archiveBookingPage)}><Archive /> Archive</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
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
