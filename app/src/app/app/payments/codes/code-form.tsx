'use client'

import { useActionState, useEffect, useState, useTransition } from 'react'
import { CircleCheck, CircleOff, LoaderCircle, MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Field, TextField } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { deleteCode, saveCode, setCodeOn, type CodeState } from './actions'

export interface CodeValues { code: string; kind: 'percent' | 'amount'; off: string; lastDay: string; maxUses: string }
const BLANK: CodeValues = { code: '', kind: 'percent', off: '', lastDay: '', maxUses: '' }

/** The form for a new code, or one that's there already. */
function CodeForm({ id, before = BLANK, today, onDone }: { id: string | null; before?: CodeValues; today: string; onDone: () => void }) {
  const [state, action, pending] = useActionState<CodeState, FormData>(saveCode.bind(null, id), {})
  const [v, setV] = useState(before)
  const set = (change: Partial<CodeValues>) => setV((now) => ({ ...now, ...change }))
  const e = state.errors ?? {}
  useEffect(() => { if (state.ok) onDone() }, [state, onDone])
  return (
    <form action={action} className="grid gap-5" noValidate>
      <TextField id="code" label="Code" value={v.code} onChange={(ev) => set({ code: ev.target.value })} error={e.code} hint="What people type. Capitals don’t matter." placeholder="SPRING20" className="uppercase placeholder:normal-case" autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={40} />
      <Field id="off" label="Takes off" error={e.off}>
        <div className="flex gap-2">
          <Input id="off" name="off" inputMode="decimal" before={v.kind === 'amount' ? '$' : undefined} value={v.off} onChange={(ev) => set({ off: ev.target.value })} placeholder={v.kind === 'percent' ? '20' : '10'} maxLength={10} aria-invalid={e.off ? true : undefined} aria-describedby={e.off ? 'off-note' : undefined} className="flex-1" />
          <NativeSelect name="kind" aria-label="Percent or dollars" value={v.kind} onChange={(ev) => set({ kind: ev.target.value as CodeValues['kind'] })} className="w-32">
            <option value="percent">percent</option>
            <option value="amount">dollars</option>
          </NativeSelect>
        </div>
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <TextField id="lastDay" label="Last day" optional type="date" min={today} value={v.lastDay} onChange={(ev) => set({ lastDay: ev.target.value })} error={e.lastDay} hint="It works until midnight." />
        <TextField id="maxUses" label="Most uses" optional inputMode="numeric" value={v.maxUses} onChange={(ev) => set({ maxUses: ev.target.value })} error={e.maxUses} hint="By everyone together." maxLength={7} />
      </div>
      {state.message && <Alert variant="destructive"><AlertDescription>{state.message}</AlertDescription></Alert>}
      <div className="flex justify-end gap-2">
        <DialogClose asChild><Button type="button" variant="outline" disabled={pending}>Cancel</Button></DialogClose>
        <Button type="submit" disabled={pending}>{pending ? 'Saving…' : id ? 'Save' : 'Create code'}</Button>
      </div>
    </form>
  )
}

export function NewCode({ today, quiet }: { today: string; /** On an empty list, under the main one. */ quiet?: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button type="button" variant={quiet ? 'outline' : 'default'} onClick={() => setOpen(true)}><Plus aria-hidden="true" /> New code</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <div className="grid gap-1.5">
            <DialogTitle>New discount code</DialogTitle>
            <DialogDescription>It works on everything you charge for.</DialogDescription>
          </div>
          <CodeForm id={null} today={today} onDone={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </>
  )
}

/** What can be done with a code, behind a "More" button. */
export function CodeMenu({ id, values, on, used, today }: { id: string; values: CodeValues; on: boolean; used: boolean; today: string }) {
  const [open, setOpen] = useState(false)
  const [message, setMessage] = useState<string>()
  const [pending, start] = useTransition()
  const run = (action: () => Promise<CodeState>) => start(async () => setMessage((await action()).message))
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" disabled={pending} aria-busy={pending} aria-label={`More for ${values.code}`}>{pending ? <LoaderCircle className="animate-spin" /> : <MoreHorizontal />}</Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setOpen(true)}><Pencil /> Edit</DropdownMenuItem>
          {on
            ? <DropdownMenuItem onSelect={() => run(() => setCodeOn(id, false))}><CircleOff /> Turn off</DropdownMenuItem>
            : <DropdownMenuItem onSelect={() => run(() => setCodeOn(id, true))}><CircleCheck /> Turn on again</DropdownMenuItem>}
          {!used && <DropdownMenuItem onSelect={() => run(() => deleteCode(id))}><Trash2 /> Delete</DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>
      {message && <p role="alert" className="text-destructive basis-full text-xs">{message}</p>}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <div className="grid gap-1.5">
            <DialogTitle>Edit {values.code}</DialogTitle>
            <DialogDescription>{used ? 'What people have already paid stays the same.' : 'Nobody has used it yet.'}</DialogDescription>
          </div>
          <CodeForm id={id} before={values} today={today} onDone={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </>
  )
}
