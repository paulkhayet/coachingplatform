'use client'

import { useState, useTransition } from 'react'
import { LoaderCircle, Trash2 } from 'lucide-react'
import { CopyButton } from '@/components/copy-button'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { deleteZapierKey, makeZapierKey } from './zapier-actions'

/** Makes a key and shows it, which only happens once. */
export function NewKey({ first }: { first: boolean }) {
  const [made, setMade] = useState<{ key: string } | { message: string }>()
  const [open, setOpen] = useState(false)
  const [pending, start] = useTransition()
  const make = () => start(async () => {
    const result = await makeZapierKey()
    setMade(result)
    setOpen('key' in result)
  })
  return (
    <>
      <Button type="button" variant={first ? 'default' : 'outline'} disabled={pending} onClick={make}>{pending ? 'One moment…' : first ? 'Get a key for Zapier' : 'Make another key'}</Button>
      {made && 'message' in made && <Alert variant="destructive" className="basis-full"><AlertDescription>{made.message}</AlertDescription></Alert>}
      <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) setMade(undefined) }}>
        <DialogContent>
          <div className="grid gap-1.5">
            <DialogTitle>Your key for Zapier</DialogTitle>
            <DialogDescription>Paste it into Zapier when it asks. You won’t see it here again, so copy it now.</DialogDescription>
          </div>
          {made && 'key' in made && (
            <div className="grid gap-3">
              <code className="bg-muted rounded-md px-3 py-2.5 font-mono text-xs break-all">{made.key}</code>
              <div><CopyButton text={made.key} label="Copy key" describe="Copy the key" /></div>
            </div>
          )}
          <p className="text-muted-foreground text-sm">Anyone who has it can see your guests’ details, so keep it to yourself.</p>
          <div className="flex justify-end"><DialogClose asChild><Button type="button">Done</Button></DialogClose></div>
        </DialogContent>
      </Dialog>
    </>
  )
}

/** Asks first, because the Zaps that use it stop. */
export function DeleteKey({ id, ending, zaps }: { id: string; ending: string; zaps: number }) {
  const [open, setOpen] = useState(false)
  const [pending, start] = useTransition()
  return (
    <>
      <Button type="button" variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={`Delete the key ending in ${ending}`} title="Delete" onClick={() => setOpen(true)}><Trash2 /></Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <div className="grid gap-1.5">
            <DialogTitle>Delete the key ending in {ending}?</DialogTitle>
            <DialogDescription>{zaps ? `${zaps === 1 ? 'One Zap uses' : `${zaps} Zaps use`} it, and will stop hearing about bookings.` : 'Zapier can’t use it any more.'} This can’t be undone.</DialogDescription>
          </div>
          <div className="flex justify-end gap-2">
            <DialogClose asChild><Button type="button" variant="outline" disabled={pending}>Keep it</Button></DialogClose>
            <Button type="button" variant="destructive" disabled={pending} onClick={() => start(async () => { await deleteZapierKey(id); setOpen(false) })}>{pending && <LoaderCircle className="animate-spin" aria-hidden="true" />} Delete key</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
