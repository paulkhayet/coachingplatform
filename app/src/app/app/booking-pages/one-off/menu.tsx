'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { CircleOff, LoaderCircle, Mail, MoreHorizontal, Pencil } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { turnOneOff } from './actions'

function useTurn(id: string) {
  const [message, setMessage] = useState<string>()
  const [pending, start] = useTransition()
  return { message, pending, turn: (on: boolean) => start(async () => { setMessage((await turnOneOff(id, on)).message) }) }
}
const Wrong = ({ children }: { children?: string }) => <p role="alert" className="text-destructive basis-full text-xs empty:hidden">{children}</p>

/** What else can be done with a one-off's link, behind a "More" button. `here` is for its own page. */
export function OneOffMenu({ id, title, here = false }: { id: string; title: string; here?: boolean }) {
  const { message, pending, turn } = useTurn(id)
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" disabled={pending} aria-busy={pending} aria-label={`More for ${title}`}>{pending ? <LoaderCircle className="animate-spin" /> : <MoreHorizontal />}</Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {!here && <DropdownMenuItem asChild><Link href={`/app/booking-pages/one-off/${id}`}><Pencil /> Edit</Link></DropdownMenuItem>}
          <DropdownMenuItem asChild><Link href={`/app/booking-pages/times?one=${id}`}><Mail /> Times for an email</Link></DropdownMenuItem>
          <DropdownMenuItem onSelect={() => turn(false)}><CircleOff /> Turn off</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Wrong>{message}</Wrong>
    </>
  )
}

export function TurnOnAgain({ id, title }: { id: string; title: string }) {
  const { message, pending, turn } = useTurn(id)
  return (
    <>
      <Button variant="outline" size="sm" disabled={pending} onClick={() => turn(true)} aria-label={`Turn on ${title} again`}>{pending ? 'Turning on…' : 'Turn on again'}</Button>
      <Wrong>{message}</Wrong>
    </>
  )
}
