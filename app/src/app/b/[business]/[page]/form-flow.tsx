'use client'

import { useActionState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowRight, ExternalLink, MessageSquareText } from 'lucide-react'
import { bringIntoView } from '@/components/booking/bring-into-view'
import { countFormStart, noteSource } from '@/components/booking/count-visit'
import { StatusHeader } from '@/components/booking/guest-frame'
import { QuestionFields } from '@/components/booking/question-fields'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { TextField } from '@/components/ui/field'
import type { BookingQuestion } from '@/db/schema'
import { siteOf } from '@/lib/booking/after-booking'
import type { Prefill } from '@/lib/booking/prefill'
import type { AnswerState } from './form-actions'

export function AnswerForm({ questions, askContact, prefill, business, visit, embedded, action }: { questions: BookingQuestion[]; askContact: boolean; prefill: Prefill; business: string; /** Which form to count it on once they begin. */ visit: { business: string; page: string }; embedded: boolean; action: (prev: AnswerState, formData: FormData) => Promise<AnswerState> }) {
  const router = useRouter()
  const [state, formAction, pending] = useActionState<AnswerState, FormData>(action, {})
  const { next, errors = {}, values } = state
  const form = useRef<HTMLFormElement>(null)
  const began = useRef(false)
  const thanks = useRef<HTMLDivElement>(null)
  const path = next && 'path' in next ? next.path : undefined
  const url = next && 'url' in next ? next.url : undefined

  useEffect(noteSource, [])
  useEffect(() => {
    if (path) router.push(path)
  }, [path, router])
  // Browsers can refuse this from inside another website, so there's a button for it too.
  useEffect(() => {
    if (url) window.open(url, '_top')
  }, [url])
  useEffect(() => {
    if (next && !path) bringIntoView(thanks.current)
  }, [next, path])
  useEffect(() => {
    if (state.errors) form.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid] input')?.focus()
  }, [state])

  if (next && !path) {
    return (
      <div ref={thanks} role="status" className="mx-auto grid h-full min-h-40 max-w-md content-center gap-6 text-sm">
        <StatusHeader as="h2" icon={'text' in next ? MessageSquareText : ArrowRight} tone="success" title={'text' in next ? 'Thanks for your answers' : `Taking you to ${siteOf(url!)}`}>
          {'text' in next && <span className="whitespace-pre-line">{next.text}</span>}
        </StatusHeader>
        {url && <Button asChild size="lg" className="justify-self-center"><a href={url} target={embedded ? '_blank' : undefined} rel="noopener">Continue to {siteOf(url)} <ExternalLink /></a></Button>}
      </div>
    )
  }
  const busy = pending || Boolean(path)
  return (
    <form ref={form} action={formAction} className="grid max-w-lg gap-5" noValidate onInput={() => { if (!began.current) countFormStart(visit.business, visit.page); began.current = true }}>
      {state.message && <Alert variant="destructive"><AlertDescription>{state.message}</AlertDescription></Alert>}
      {askContact ? (
        <>
          <TextField id="name" label="Your name" autoComplete="name" defaultValue={(values?.name as string) ?? prefill.name} error={errors.name} />
          <TextField id="email" label="Email" type="email" autoComplete="email" defaultValue={(values?.email as string) ?? prefill.email} error={errors.email} />
        </>
      ) : prefill.name && prefill.email && (
        <><input type="hidden" name="name" value={prefill.name} /><input type="hidden" name="email" value={prefill.email} /></>
      )}
      <QuestionFields questions={questions} values={values} errors={errors} />
      {/* Hidden from people; bots that fill every field are rejected. */}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
      <div className="grid grid-cols-1 gap-3">
        <Button type="submit" size="lg" className="sm:justify-self-start" disabled={busy}>{busy ? 'One moment…' : 'Continue'}</Button>
        <p className="text-muted-foreground text-xs">{business} gets your answers.</p>
      </div>
    </form>
  )
}
