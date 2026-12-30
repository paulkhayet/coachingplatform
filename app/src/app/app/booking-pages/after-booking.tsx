'use client'

import { Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Choice } from '@/components/ui/choice'
import { FieldError, TextField } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { MAX_AFTER_LINKS, MAX_LINK_LABEL, webAddress, type AfterLink } from '@/lib/booking/after-booking'
import type { FieldErrors } from '@/lib/validation'

export interface AfterBooking { /** They chose a page of their own. */ own: boolean; url: string; links: AfterLink[] }

/** What guests see once they've booked (D-162): our confirmation, with links of the host's own, or the host's page. */
export function AfterBookingEditor({ value, onChange, needsApproval, errors }: { value: AfterBooking; onChange: (value: AfterBooking) => void; needsApproval: boolean; errors: FieldErrors }) {
  const { own } = value
  const change = (i: number, patch: Partial<AfterLink>) => onChange({ ...value, links: value.links.map((l, j) => (j === i ? { ...l, ...patch } : l)) })
  return (
    <>
      {/* What isn't chosen stays here while the form is open, and isn't saved. */}
      <input type="hidden" name="afterUrl" value={own ? value.url : ''} />
      <input type="hidden" name="afterLinks" value={JSON.stringify(own ? [] : value.links)} />
      <fieldset className="grid gap-3">
        <legend className="sr-only">What guests see after booking</legend>
        <Choice type="radio" name="afterMode" value="ours" checked={!own} onChange={() => onChange({ ...value, own: false })} hint="The time and place, buttons to add it to their calendar, and any links you add here.">Show our confirmation page</Choice>
        {!own && (
          <div className="ml-6.5 grid gap-2">
            {value.links.map((link, i) => (
              <div key={i} className="flex items-start gap-2">
                <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2">
                  <Input aria-label={`Link ${i + 1}, what it says`} placeholder="How to prepare" maxLength={MAX_LINK_LABEL} value={link.label} onChange={(ev) => change(i, { label: ev.target.value })} aria-invalid={(Boolean(errors.afterLinks) && !link.label.trim()) || undefined} />
                  <Input aria-label={`Link ${i + 1}, where it goes`} placeholder="example.com/prepare" inputMode="url" autoCapitalize="none" spellCheck={false} maxLength={500} value={link.url} onChange={(ev) => change(i, { url: ev.target.value })} aria-invalid={(Boolean(errors.afterLinks) && !webAddress(link.url)) || undefined} />
                </div>
                <Button type="button" variant="ghost" size="icon-sm" className="text-muted-foreground mt-0.5" aria-label={`Remove link ${i + 1}`} onClick={() => onChange({ ...value, links: value.links.filter((_, j) => j !== i) })}><Trash2 /></Button>
              </div>
            ))}
            {errors.afterLinks && <FieldError>{errors.afterLinks}</FieldError>}
            {value.links.length < MAX_AFTER_LINKS && <Button type="button" variant="ghost" size="sm" className="text-primary -ml-2.5 justify-self-start" onClick={() => onChange({ ...value, links: [...value.links, { label: '', url: '' }] })}><Plus /> Add a link</Button>}
          </div>
        )}
        <Choice type="radio" name="afterMode" value="own" checked={own} onChange={() => onChange({ ...value, own: true })} hint={`Like a thank-you page on your website. They still get our confirmation email.${needsApproval ? ' Since you accept each booking first, guests who send a request stay on our page.' : ''}`}>Send them to your own page</Choice>
        {own && <TextField id="afterUrlTyped" name="afterUrlTyped" label="Web address" type="url" inputMode="url" autoCapitalize="none" spellCheck={false} maxLength={500} placeholder="example.com/thanks" value={value.url} onChange={(ev) => onChange({ ...value, url: ev.target.value })} error={errors.afterUrl} fieldClassName="ml-6.5" />}
      </fieldset>
    </>
  )
}
