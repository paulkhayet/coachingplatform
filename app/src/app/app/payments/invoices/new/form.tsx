'use client'

import { useActionState, useState } from 'react'
import { Plus, X } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Field, FieldError, TextField } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { DUE_IN, MAX_LINES, typedCents, type TypedLine } from '@/lib/booking/invoice-lines'
import { formatCents } from '@/lib/booking/money'
import { createInvoice, type InvoiceState } from '../actions'

const BLANK: TypedLine = { what: '', quantity: '1', price: '' }

export function InvoiceForm() {
  const [state, action, pending] = useActionState<InvoiceState, FormData>(createInvoice, {})
  const [v, setV] = useState({ clientName: '', clientEmail: '', due: '14', note: '' })
  const [lines, setLines] = useState([{ ...BLANK, key: 0 }])
  const set = (change: Partial<typeof v>) => setV((now) => ({ ...now, ...change }))
  const change = (key: number, to: Partial<TypedLine>) => setLines((all) => all.map((l) => (l.key === key ? { ...l, ...to } : l)))
  const e = state.errors ?? {}
  const total = lines.reduce((sum, l) => sum + (typedCents(l) ?? 0), 0)
  return (
    <form action={action} className="grid grid-cols-1 gap-6" noValidate>
      <input type="hidden" name="lines" value={JSON.stringify(lines.map(({ what, quantity, price }) => ({ what, quantity, price })))} />
      <section className="bg-card grid gap-5 rounded-xl border p-5 shadow-xs sm:grid-cols-2">
        <TextField id="clientName" label="Their name" value={v.clientName} onChange={(ev) => set({ clientName: ev.target.value })} error={e.clientName} autoComplete="off" maxLength={120} />
        <TextField id="clientEmail" label="Their email" type="email" value={v.clientEmail} onChange={(ev) => set({ clientEmail: ev.target.value })} error={e.clientEmail} autoComplete="off" maxLength={254} />
      </section>
      <section className="bg-card grid grid-cols-1 gap-4 rounded-xl border p-5 shadow-xs" aria-labelledby="lines-title">
        <h2 id="lines-title" className="text-sm font-medium">What they’re paying for</h2>
        <ul className="grid grid-cols-1 gap-4">
          {lines.map((l, i) => {
            const cents = typedCents(l)
            const n = i + 1
            return (
              <li key={l.key} className="grid grid-cols-[4.5rem_minmax(0,1fr)_auto] items-end gap-x-2 gap-y-2 not-first:border-t not-first:pt-4 sm:grid-cols-[minmax(0,1fr)_4.5rem_8rem_5.5rem_auto] sm:not-first:border-0 sm:not-first:pt-0">
                <label className="col-span-full grid gap-1.5 text-xs font-medium sm:col-span-1"><span className={i ? 'sm:sr-only' : undefined}>For<span className="sr-only"> (line {n})</span></span>
                  <Input id={`what-${l.key}`} value={l.what} onChange={(ev) => change(l.key, { what: ev.target.value })} placeholder="Logo design" maxLength={200} />
                </label>
                <label className="grid gap-1.5 text-xs font-medium"><span className={i ? 'sm:sr-only' : undefined}>How many<span className="sr-only"> (line {n})</span></span>
                  <Input id={`quantity-${l.key}`} value={l.quantity} onChange={(ev) => change(l.key, { quantity: ev.target.value })} inputMode="decimal" maxLength={8} />
                </label>
                <label className="grid gap-1.5 text-xs font-medium"><span className={i ? 'sm:sr-only' : undefined}>Price each<span className="sr-only"> (line {n})</span></span>
                  <Input id={`price-${l.key}`} value={l.price} onChange={(ev) => change(l.key, { price: ev.target.value })} before="$" inputMode="decimal" placeholder="120" maxLength={12} />
                </label>
                <p className="text-muted-foreground hidden h-9 items-center justify-end text-sm tabular-nums sm:flex">{cents === null ? '' : formatCents(cents)}</p>
                <Button type="button" variant="ghost" size="icon" onClick={() => setLines((all) => (all.length > 1 ? all.filter((o) => o.key !== l.key) : [{ ...BLANK, key: l.key + 1 }]))} aria-label={`Remove line ${n}`}><X aria-hidden="true" /></Button>
              </li>
            )
          })}
        </ul>
        {e.lines && <FieldError role="alert">{e.lines}</FieldError>}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
          <Button type="button" variant="outline" size="sm" disabled={lines.length >= MAX_LINES} onClick={() => setLines((all) => [...all, { ...BLANK, key: Math.max(...all.map((l) => l.key)) + 1 }])}><Plus aria-hidden="true" /> Add another</Button>
          <p className="text-sm">Total <span className="ml-1.5 text-base font-semibold tabular-nums">{formatCents(total)}</span></p>
        </div>
      </section>
      <section className="bg-card grid gap-5 rounded-xl border p-5 shadow-xs">
        <Field id="due" label="Due" error={e.due} className="sm:max-w-56">
          <NativeSelect id="due" name="due" value={v.due} onChange={(ev) => set({ due: ev.target.value })}>
            {DUE_IN.map((d) => <option key={d} value={d}>{d ? `In ${d} days` : 'Today'}</option>)}
          </NativeSelect>
        </Field>
        <Field id="note" label="Note" optional error={e.note}>
          <Textarea id="note" name="note" rows={3} maxLength={1000} value={v.note} onChange={(ev) => set({ note: ev.target.value })} placeholder="Thanks for working with us." aria-invalid={!!e.note || undefined} />
        </Field>
      </section>
      {state.message && <Alert variant="destructive"><AlertDescription>{state.message}</AlertDescription></Alert>}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button type="submit" disabled={pending}>{pending ? 'Sending…' : 'Send invoice'}</Button>
        <p className="text-muted-foreground text-sm">It can’t be changed once it’s sent, only cancelled.</p>
      </div>
    </form>
  )
}
