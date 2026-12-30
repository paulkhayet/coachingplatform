'use client'

import { useState, useTransition } from 'react'
import { Tag, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { offText, type AppliedCode } from '@/lib/booking/discounts'

/**
 * A discount code (D-171): asked for only when someone has one, and checked before they pay so they see the new price.
 * What's typed goes with the form either way, and the server has the last word.
 */
export function DiscountField({ applied, onApply, check, error, typed = '' }: { applied: AppliedCode | null; onApply: (code: AppliedCode | null) => void; check: (typed: string) => Promise<AppliedCode | { problem: string }>; error?: string; /** What was in it when the form came back with a mistake. */ typed?: string }) {
  const [open, setOpen] = useState(Boolean(typed || error))
  const [text, setText] = useState(typed)
  const [problem, setProblem] = useState<string>()
  const [pending, start] = useTransition()
  const wrong = problem ?? error
  const apply = () => start(async () => {
    const found = await check(text).catch(() => ({ problem: 'We couldn’t check this code. Please try again' }))
    setProblem('problem' in found ? found.problem : undefined)
    if (!('problem' in found)) onApply(found)
  })

  if (applied && !error) {
    return (
      <p className="flex items-center gap-2 text-sm" role="status">
        <input type="hidden" name="code" value={applied.code} />
        <Tag className="text-success size-4 shrink-0" aria-hidden="true" />
        <span className="min-w-0 break-words"><span className="font-medium">{applied.code}</span>, {offText(applied)}</span>
        <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove the code ${applied.code}`} className="text-muted-foreground -my-1" onClick={() => { onApply(null); setText(''); setProblem(undefined) }}><X aria-hidden="true" /></Button>
      </p>
    )
  }
  if (!open) return <Button type="button" variant="ghost" size="sm" className="text-primary -my-1 -ml-2.5 justify-self-start" onClick={() => setOpen(true)}><Tag aria-hidden="true" /> Have a discount code?</Button>
  return (
    <Field id="code" label="Discount code" optional error={wrong}>
      <div className="flex gap-2">
        <Input id="code" name="code" value={text} maxLength={40} autoCapitalize="characters" autoComplete="off" spellCheck={false} autoFocus={!typed && !error} className="uppercase"
          aria-invalid={wrong ? true : undefined} aria-describedby={wrong ? 'code-note' : undefined}
          onChange={(ev) => { setText(ev.target.value); setProblem(undefined); if (error) onApply(null) }}
          // Enter checks the code rather than booking at the full price.
          onKeyDown={(ev) => { if (ev.key === 'Enter' && text.trim()) { ev.preventDefault(); apply() } }} />
        <Button type="button" variant="outline" disabled={pending || !text.trim()} onClick={apply}>{pending ? 'Checking…' : 'Apply'}</Button>
      </div>
    </Field>
  )
}
