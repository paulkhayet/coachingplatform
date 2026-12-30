'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { CircleCheck, CircleOff, Eye, LoaderCircle, MoreHorizontal, Send, Trash2 } from 'lucide-react'
import { CopyButton } from '@/components/copy-button'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { WEBHOOKS_PATH } from '@/lib/settings-paths'
import { deleteWebhook, showSecret, tryWebhook, turnWebhook } from './actions'

/** Sends an example, and says whether it arrived. */
export function TryWebhook({ id }: { id: string }) {
  const [said, setSaid] = useState<{ ok: boolean; text: string }>()
  const [pending, start] = useTransition()
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => start(async () => { setSaid(undefined); setSaid(await tryWebhook(id)) })}>{pending ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <Send aria-hidden="true" />} {pending ? 'Sending…' : 'Send an example'}</Button>
      {said && <p role={said.ok ? 'status' : 'alert'} className={`text-sm ${said.ok ? 'text-success' : 'text-destructive'}`}>{said.text}</p>}
    </div>
  )
}

/** Kept out of the page until someone asks for it. */
export function Secret({ id }: { id: string }) {
  const [secret, setSecret] = useState<string | null>()
  const [pending, start] = useTransition()
  if (!secret) return (
    <div className="flex flex-wrap items-center gap-3">
      <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => start(async () => setSecret(await showSecret(id)))}><Eye aria-hidden="true" /> {pending ? 'One moment…' : 'Show it'}</Button>
      {secret === null && <p role="alert" className="text-destructive text-sm">We couldn’t show it. Refresh the page and try again.</p>}
    </div>
  )
  return (
    <div className="flex flex-wrap items-center gap-2">
      <code className="bg-muted min-w-0 rounded-md px-2.5 py-1.5 font-mono text-xs break-all">{secret}</code>
      <CopyButton text={secret} label="Copy" describe="Copy the signing secret" />
    </div>
  )
}

export function WebhookMenu({ id, on }: { id: string; on: boolean }) {
  const [message, setMessage] = useState<string>()
  const [pending, start] = useTransition()
  const router = useRouter()
  return (
    <>
      {!on && <Button type="button" size="sm" disabled={pending} onClick={() => start(async () => setMessage((await turnWebhook(id, true)).message))}><CircleCheck aria-hidden="true" /> Turn on again</Button>}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" disabled={pending} aria-busy={pending} aria-label="More for this webhook">{pending ? <LoaderCircle className="animate-spin" /> : <MoreHorizontal />}</Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {on && <DropdownMenuItem onSelect={() => start(async () => setMessage((await turnWebhook(id, false)).message))}><CircleOff /> Turn off</DropdownMenuItem>}
          <DropdownMenuItem onSelect={() => start(async () => { await deleteWebhook(id); router.push(WEBHOOKS_PATH) })}><Trash2 /> Delete</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {message && <p role="alert" className="text-destructive basis-full text-xs">{message}</p>}
    </>
  )
}
