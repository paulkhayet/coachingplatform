'use client'

import { useEffect, useState, useTransition } from 'react'
import { CircleCheck, CircleOff, ExternalLink, LoaderCircle, MoreHorizontal, Send } from 'lucide-react'
import { CopyButton } from '@/components/copy-button'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { endInvoice, sendAgain, type InvoiceDone } from './actions'

/** What can be done with one invoice. Only an open one can be sent again, marked paid or cancelled. */
export function InvoiceActions({ id, name, total, open, url, stripeUrl }: { id: string; name: string; total: string; open: boolean; url?: string; stripeUrl: string }) {
  const [said, setSaid] = useState<{ text: string; bad?: boolean }>()
  const [asking, setAsking] = useState<'void' | 'paid' | null>(null)
  const [pending, start] = useTransition()
  const run = (action: () => Promise<InvoiceDone>, done?: string) => start(async () => {
    const r = await action()
    setAsking(null)
    setSaid(r.message ? { text: r.message, bad: true } : done ? { text: done } : undefined)
  })
  useEffect(() => {
    if (!said || said.bad) return
    const t = setTimeout(() => setSaid(undefined), 4000)
    return () => clearTimeout(t)
  }, [said])
  return (
    <div className="flex flex-wrap items-center gap-2 sm:justify-end">
      {open && url && <CopyButton text={url} describe={`Copy the link to ${name}’s invoice`} />}
      {open && <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => run(() => sendAgain(id), 'Sent again')}><Send aria-hidden="true" /> Send again</Button>}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" disabled={pending} aria-busy={pending} aria-label={`More for ${name}’s invoice`}>{pending ? <LoaderCircle className="animate-spin" /> : <MoreHorizontal />}</Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {url && <DropdownMenuItem asChild><a href={url} target="_blank" rel="noopener noreferrer"><ExternalLink /> See what they see</a></DropdownMenuItem>}
          <DropdownMenuItem asChild><a href={stripeUrl} target="_blank" rel="noopener noreferrer"><ExternalLink /> See in Stripe</a></DropdownMenuItem>
          {open && <DropdownMenuItem onSelect={() => setAsking('paid')}><CircleCheck /> Mark as paid</DropdownMenuItem>}
          {open && <DropdownMenuItem onSelect={() => setAsking('void')}><CircleOff /> Cancel invoice</DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>
      {said && <p role={said.bad ? 'alert' : 'status'} className={`basis-full text-xs sm:text-right ${said.bad ? 'text-destructive' : 'text-muted-foreground'}`}>{said.text}</p>}
      <Dialog open={asking !== null} onOpenChange={(o) => !o && setAsking(null)}>
        <DialogContent>
          <div className="grid gap-1.5">
            <DialogTitle>{asking === 'paid' ? 'Mark this invoice as paid?' : 'Cancel this invoice?'}</DialogTitle>
            <DialogDescription>{asking === 'paid' ? `Use this if ${name} paid you the ${total} some other way, like cash or a bank transfer. It can’t be undone.` : `${name} won’t be able to pay it any more, and it can’t be undone. We don’t email them about it.`}</DialogDescription>
          </div>
          <div className="flex justify-end gap-2">
            <DialogClose asChild><Button type="button" variant="outline" disabled={pending}>Go back</Button></DialogClose>
            <Button type="button" variant={asking === 'paid' ? 'default' : 'destructive'} disabled={pending} onClick={() => asking && run(() => endInvoice(id, asking))}>{pending ? 'One moment…' : asking === 'paid' ? 'Mark as paid' : 'Cancel invoice'}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
