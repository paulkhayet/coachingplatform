'use client'

import { useState } from 'react'
import { ChevronDown, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Choice } from '@/components/ui/choice'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Hint } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { EMAIL_MOMENTS, MAX_AUTO_EMAILS, MAX_BODY, MAX_SUBJECT, READY_EMAILS, delaysFor, isFollowUp, newEmailId, whenLabel, type AutoEmail, type EmailMoment } from '@/lib/booking/auto-emails'
import { reminderLabel } from '@/lib/booking/reminders'
import { cn } from '@/lib/utils'

/** The emails an event type sends by itself (D-158): one line each, and the one being written open. */
export function EmailsEditor({ emails, onChange, wrong, preview, fixed = false }: { /** A template sets these (D-159): they can be read, but not changed. */ fixed?: boolean; emails: AutoEmail[]; onChange: (emails: AutoEmail[]) => void; /** Something's missing in one of them. */ wrong: boolean; preview: (email: AutoEmail) => React.ReactNode }) {
  const [open, setOpen] = useState<string | null>(null)
  const update = (id: string, patch: Partial<AutoEmail>) => onChange(emails.map((e) => (e.id === id ? { ...e, ...patch } : e)))
  const add = (email: (typeof READY_EMAILS)[number]['email']) => {
    const id = newEmailId()
    onChange([...emails, { ...email, id, since: 0 }])
    setOpen(id)
  }
  return (
    <div className="grid grid-cols-1 gap-4">
      {emails.length > 0 && (
        <ul className="divide-y rounded-lg border">
          {emails.map((e) => {
            const missing = wrong && (!e.subject.trim() || !e.body.trim())
            const shown = open === e.id || missing
            const at = (what: string) => `email-${e.id}-${what}`
            const move = (on: EmailMoment) => update(e.id, { on, ...(delaysFor(on).includes(e.minutes) ? {} : { minutes: on === 'before' ? 1440 : 0 }) })
            return (
              <li key={e.id} className="grid grid-cols-1">
                <div className="flex items-center gap-1 pr-2">
                  <button type="button" aria-expanded={shown} aria-controls={at('edit')} onClick={() => setOpen(shown ? null : e.id)} className="focus-ring-inset hover:bg-muted/60 flex min-w-0 flex-1 items-center gap-3 rounded-lg py-3 pr-2 pl-4 text-left text-sm transition-colors">
                    <span className="grid min-w-0 flex-1 gap-0.5"><span className="truncate font-medium">{e.subject.trim() || 'No subject yet'}</span><span className="text-muted-foreground">{whenLabel(e)}</span></span>
                    <ChevronDown aria-hidden="true" className={cn('text-muted-foreground size-4 shrink-0 transition-transform', shown && 'rotate-180')} />
                  </button>
                  {!fixed && <Button type="button" variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={`Remove “${e.subject}”`} onClick={() => onChange(emails.filter((x) => x.id !== e.id))}><Trash2 /></Button>}
                </div>
                {shown && (
                  <div id={at('edit')} className="grid grid-cols-1 gap-5 border-t px-4 py-5">
                    {!fixed && <><fieldset className="grid min-w-0 gap-1.5">
                      <legend className="mb-2 text-sm leading-none font-medium">Send it</legend>
                      <div className="flex flex-wrap gap-2">
                        <NativeSelect aria-label="How long" value={e.minutes} className="w-36" onChange={(ev) => update(e.id, { minutes: Number(ev.target.value) })}>
                          {[...new Set([...delaysFor(e.on), e.minutes])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{m === 0 ? 'Right away' : reminderLabel(m)}</option>)}
                        </NativeSelect>
                        <NativeSelect aria-label="Before or after what" value={e.on} className="w-56" onChange={(ev) => move(ev.target.value as EmailMoment)}>
                          {EMAIL_MOMENTS.map((m) => <option key={m.value} value={m.value}>{m.value === 'before' ? 'before' : 'after'} {m.when}</option>)}
                        </NativeSelect>
                      </div>
                      <Hint>{e.on === 'no_show' ? 'You mark a no-show on the booking’s own page.' : e.on === 'after' ? 'Not sent to someone you’ve marked as a no-show.' : 'It goes out within 15 minutes of that.'}</Hint>
                    </fieldset>
                    <div className="grid gap-2">
                      <Label htmlFor={at('subject')}>Subject</Label>
                      <Input id={at('subject')} value={e.subject} maxLength={MAX_SUBJECT} onChange={(ev) => update(e.id, { subject: ev.target.value })} aria-invalid={(missing && !e.subject.trim()) || undefined} />
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor={at('body')}>Message</Label>
                      <Textarea id={at('body')} value={e.body} rows={7} maxLength={MAX_BODY} onChange={(ev) => update(e.id, { body: ev.target.value })} aria-invalid={(missing && !e.body.trim()) || undefined} aria-describedby={at('words')} />
                      <Hint id={at('words')}>We fill in {'{name}'}, {'{event}'}, {'{host}'} and {'{business}'} for each guest.</Hint>
                    </div>
                    <Choice checked={e.again} onChange={(ev) => update(e.id, { again: ev.target.checked })} hint={isFollowUp(e.on) ? 'Guests who already have another booking with you don’t get this email.' : undefined}>Add a button to book again</Choice></>}
                    {preview(e)}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {!fixed && emails.length < MAX_AUTO_EMAILS && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button type="button" variant="outline" size="sm" className="justify-self-start"><Plus /> Add an email</Button></DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-72">
            {READY_EMAILS.map(({ name, hint, email }) => (
              <DropdownMenuItem key={name} onSelect={() => add(email)}><span className="grid gap-0.5"><span className="font-medium">{name}</span><span className="text-muted-foreground text-xs">{hint}</span></span></DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  )
}
