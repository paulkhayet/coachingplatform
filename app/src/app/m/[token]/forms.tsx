'use client'

import { Suspense, use, useActionState, useEffect, useRef, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { SlotsLoading, TimeGrid, useGuestTimezone } from '@/components/booking/time-grid'
import { timeZoneLabel } from '@/lib/time-zones'
import type { ManageState } from './actions'

type Change = (prev: ManageState, fd: FormData) => Promise<ManageState>
type Cancel = (prev: ManageState) => Promise<ManageState>

/** What a guest can do with their booking. Each opens in place, so the page starts with the booking and nothing else. */
export function ManageActions({ move, cancel }: {
  /** Left out when they can cancel but not move it. */
  move?: { /** Still on its way when the page is shown. */ starts: Promise<string[]>; note?: string; action: Change }
  cancel: { label?: string; confirm?: string; /** Why it can only be cancelled. */ why?: string; refundNote?: string; action: Cancel }
}) {
  const [open, setOpen] = useState<'move' | 'cancel' | null>(null)
  const label = cancel.label ?? 'Cancel this booking'
  if (open === 'move' && move) {
    return (
      <Section title="Reschedule" note={`Pick a new time. ${move.note ?? ''}`} onBack={() => setOpen(null)}>
        <Suspense fallback={<SlotsLoading />}><RescheduleForm times={move.starts} action={move.action} /></Suspense>
      </Section>
    )
  }
  if (open === 'cancel') {
    return (
      <Section title={label} note={cancel.refundNote || 'This can’t be undone.'}>
        <CancelForm action={cancel.action} confirm={cancel.confirm} onKeep={() => setOpen(null)} />
      </Section>
    )
  }
  return (
    <div className="grid gap-3 text-center">
      <div className="flex flex-wrap justify-center gap-2">
        {move && <Button type="button" variant="outline" onClick={() => setOpen('move')}>Reschedule</Button>}
        <Button type="button" variant={move ? 'ghost' : 'outline'} className={move && 'text-muted-foreground'} onClick={() => setOpen('cancel')}>{label}</Button>
      </div>
      {cancel.why && <p className="text-muted-foreground text-xs text-balance">{cancel.why}</p>}
    </div>
  )
}

function Section({ title, note, onBack, children }: { title: string; note: string; onBack?: () => void; children: React.ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus(), [])
  return (
    <section className="animate-in fade-in grid gap-5 duration-150">
      <div className="flex items-start gap-1">
        {onBack && <Button type="button" variant="ghost" size="icon" aria-label="Back to your booking" className="-mt-1.5 -ml-2.5" onClick={onBack}><ArrowLeft /></Button>}
        <div>
          <h2 ref={heading} tabIndex={-1} className="text-base font-semibold outline-none">{title}</h2>
          <p className="text-muted-foreground">{note}</p>
        </div>
      </div>
      {children}
    </section>
  )
}

function RescheduleForm({ times, action }: { times: Promise<string[]>; action: Change }) {
  const starts = use(times)
  const [state, formAction, pending] = useActionState<ManageState, FormData>(action, {})
  const tz = useGuestTimezone()
  const [chosen, setChosen] = useState<string | null>(null)
  if (starts.length === 0) return <p className="text-muted-foreground">There are no other open times right now.</p>
  if (!tz) return null
  const problem = state.message && <Alert variant="destructive"><AlertDescription>{state.message}</AlertDescription></Alert>
  if (!chosen) {
    return (
      <div className="grid grid-cols-1 gap-4">
        {problem}
        <TimeGrid starts={starts} tz={tz} onPick={setChosen} />
      </div>
    )
  }
  return (
    <form action={formAction} className="animate-in fade-in grid gap-4 duration-150">
      <p>
        Move to <span className="font-semibold">{new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(chosen))}</span> ({timeZoneLabel(tz)})?
      </p>
      {problem}
      <input type="hidden" name="start" value={chosen} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending} autoFocus>{pending ? 'Moving…' : 'Confirm new time'}</Button>
        <Button type="button" variant="ghost" disabled={pending} onClick={() => setChosen(null)}>Pick a different time</Button>
      </div>
    </form>
  )
}

/** Opens Stripe's page. A guest pays only after the host accepted their request (D-105). */
export function PayForm({ action, price }: { action: Cancel; price: string }) {
  const [state, formAction, pending] = useActionState<ManageState>(action, {})
  return (
    <form action={formAction} className="grid grid-cols-1 gap-3">
      {state.message && <Alert variant="destructive"><AlertDescription>{state.message}</AlertDescription></Alert>}
      <Button type="submit" size="lg" className="sm:justify-self-center" disabled={pending}>{pending ? 'Opening payment…' : `Pay ${price}`}</Button>
    </form>
  )
}

function CancelForm({ action, confirm = 'Yes, cancel it', onKeep }: { confirm?: string; action: Cancel; onKeep: () => void }) {
  const [state, formAction, pending] = useActionState<ManageState>(action, {})
  return (
    <div className="grid grid-cols-1 gap-3">
      {state.message && <Alert variant="destructive"><AlertDescription>{state.message}</AlertDescription></Alert>}
      <form action={formAction} className="flex flex-wrap gap-2">
        <Button type="submit" variant="destructive" disabled={pending}>{pending ? 'One moment…' : confirm}</Button>
        <Button type="button" variant="ghost" disabled={pending} onClick={onKeep}>Keep it</Button>
      </form>
    </div>
  )
}
