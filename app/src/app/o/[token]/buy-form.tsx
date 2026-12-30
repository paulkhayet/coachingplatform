'use client'

import { useActionState, useEffect, useRef, useState } from 'react'
import { LockKeyhole } from 'lucide-react'
import { checkCode } from '@/app/b/[business]/[page]/actions'
import { DiscountField } from '@/components/booking/discount-field'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { TextField } from '@/components/ui/field'
import { afterDiscount, type AppliedCode } from '@/lib/booking/discounts'
import { formatCents } from '@/lib/booking/money'
import type { BuyState } from './actions'

/** Who's paying, and a code if they have one. The card is typed on Stripe's page, never here. */
export function BuyForm({ action, businessId, priceCents, sessions, takesCodes }: { action: (prev: BuyState, formData: FormData) => Promise<BuyState>; businessId: string; priceCents: number; sessions: number | null; takesCodes: boolean }) {
  const [state, formAction, pending] = useActionState<BuyState, FormData>(action, {})
  const e = state.errors ?? {}
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState<AppliedCode | null>(null)
  const form = useRef<HTMLFormElement>(null)
  const price = code && !e.code ? afterDiscount(priceCents, code).price : priceCents
  useEffect(() => { if (state.errors) form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus() }, [state])
  return (
    <form ref={form} action={formAction} className="grid max-w-md gap-5" noValidate>
      <h2 className="text-lg font-semibold tracking-tight">Your details</h2>
      {state.message && <Alert variant="destructive"><AlertDescription>{state.message}</AlertDescription></Alert>}
      <TextField id="name" label="Your name" autoComplete="name" maxLength={120} value={name} onChange={(ev) => setName(ev.target.value)} error={e.name} />
      <TextField id="email" label="Email" type="email" autoComplete="email" value={email} onChange={(ev) => setEmail(ev.target.value)} error={e.email} hint={sessions ? `Your receipt goes here, with your link to book ${sessions === 1 ? 'your session' : 'your sessions'}.` : 'Your receipt goes here.'} />
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
      {takesCodes && <DiscountField key={e.code ? 'wrong' : 'ok'} applied={code} onApply={setCode} check={(typed) => checkCode(businessId, typed)} error={e.code} typed={e.code ? code?.code : undefined} />}
      {price !== priceCents && <p className="-mt-3 text-sm" role="status">You pay <span className="font-medium">{price ? formatCents(price) : 'nothing'}</span> instead of <s>{formatCents(priceCents)}</s>.</p>}
      <div className="grid gap-3">
        <Button type="submit" size="lg" disabled={pending} className="w-full">{pending ? 'One moment…' : price ? `Continue to pay ${formatCents(price)}` : sessions ? 'Get your sessions' : 'Done'}</Button>
        {price > 0 && <p className="text-muted-foreground flex items-center justify-center gap-1.5 text-xs"><LockKeyhole className="size-3.5" aria-hidden="true" /> You pay on Stripe’s secure page.</p>}
      </div>
    </form>
  )
}
