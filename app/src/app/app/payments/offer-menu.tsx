'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { CircleCheck, CircleOff, ExternalLink, LoaderCircle, MoreHorizontal, Pencil, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { deleteOffer, setOfferOn, type OfferState } from './offer-actions'

/** What else can be done with something for sale. `edit` is where to change it, or how to open its form. `away` is where to go once it's deleted. */
export function OfferMenu({ id, title, on, sold, url, edit, away }: { id: string; title: string; on: boolean; sold: boolean; url?: string; edit?: string | (() => void); away?: string }) {
  const [message, setMessage] = useState<string>()
  const [pending, start] = useTransition()
  const router = useRouter()
  const run = (action: () => Promise<OfferState>, then?: () => void) => start(async () => {
    const done = await action()
    setMessage(done.message)
    if (done.ok) then?.()
  })
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" disabled={pending} aria-busy={pending} aria-label={`More for ${title}`}>{pending ? <LoaderCircle className="animate-spin" /> : <MoreHorizontal />}</Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {typeof edit === 'string' ? <DropdownMenuItem asChild><Link href={edit}><Pencil /> Edit</Link></DropdownMenuItem> : edit && <DropdownMenuItem onSelect={edit}><Pencil /> Edit</DropdownMenuItem>}
          {url && on && <DropdownMenuItem asChild><a href={url} target="_blank" rel="noopener noreferrer"><ExternalLink /> See its page</a></DropdownMenuItem>}
          {on
            ? <DropdownMenuItem onSelect={() => run(() => setOfferOn(id, false))}><CircleOff /> Turn off</DropdownMenuItem>
            : <DropdownMenuItem onSelect={() => run(() => setOfferOn(id, true))}><CircleCheck /> Turn on again</DropdownMenuItem>}
          {!sold && <DropdownMenuItem onSelect={() => run(() => deleteOffer(id), away ? () => router.push(away) : undefined)}><Trash2 /> Delete</DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>
      {message && <p role="alert" className="text-destructive basis-full text-xs">{message}</p>}
    </>
  )
}
