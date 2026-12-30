'use client'

import { useActionState, useState } from 'react'
import { LinkIsFree, typedLink, useLinkCheck } from '@/components/link-check'
import { TimeZoneSelect } from '@/components/time-zone-select'
import { Button } from '@/components/ui/button'
import { Field, TextField } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { slugify } from '@/lib/validation'
import { createBusiness, createPersonalAccount, type OnboardingState } from './actions'

/**
 * `suggested` is the link they asked for on the home page (D-183), or a free one based on their name, worked out by the server. `savedZone` is set for
 * someone who already has weekly hours, from working at a business.
 */
export function PersonalAccountForm({ name: startName, suggested, savedZone }: { name: string; suggested: string; savedZone?: string }) {
  const [state, action, pending] = useActionState<OnboardingState, FormData>(createPersonalAccount, {})
  const [name, setName] = useState(startName)
  const [slug, setSlug] = useState(suggested)
  const [slugEdited, setSlugEdited] = useState(Boolean(suggested))
  const shownSlug = slugEdited ? slug : slugify(name)
  const { problem } = useLinkCheck(shownSlug)
  const submittedError = state.values?.slug === shownSlug ? state.errors?.slug : undefined
  const slugError = problem === undefined ? submittedError : problem

  return (
    <form action={action} className="grid grid-cols-1 gap-5" noValidate>
      {state.message && <Alert variant="destructive"><AlertDescription>{state.message}</AlertDescription></Alert>}
      <TextField id="name" label="Your name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Alex Rivera" autoFocus={!startName} error={state.errors?.name} hint="Shown to the people who book with you." />
      <Field id="slug" label="Your link">
        <Input id="slug" name="slug" before="schedulefa.st/" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={50} value={shownSlug} placeholder="alex-rivera" aria-invalid={slugError ? true : undefined} aria-describedby="slug-note"
          onChange={(e) => { setSlugEdited(true); setSlug(typedLink(e.target.value)) }} />
        <p id="slug-note" aria-live="polite" className={slugError ? 'text-destructive text-xs' : 'text-muted-foreground text-xs'}>
          {slugError ?? (problem === null ? <LinkIsFree /> : 'You can change it later in Settings.')}
        </p>
      </Field>
      <Field id="timezone" label="Your time zone" error={state.errors?.timezone} hint={savedZone ? 'People can book you in the weekly hours you’ve already set.' : 'People can book you weekdays, 9 to 5. You can change your hours any time.'}>
        <TimeZoneSelect defaultValue={savedZone} invalid={!!state.errors?.timezone} />
      </Field>
      <Button type="submit" size="lg" disabled={pending}>{pending ? 'Creating your link…' : 'Create my link'}</Button>
    </form>
  )
}

export function BusinessForm() {
  const [state, action, pending] = useActionState<OnboardingState, FormData>(createBusiness, {})
  const [name, setName] = useState(state.values?.name ?? '')
  const [slug, setSlug] = useState(state.values?.slug ?? '')
  const [slugEdited, setSlugEdited] = useState(false)
  const shownSlug = slugEdited ? slug : slugify(name)

  return (
    <form action={action} className="grid grid-cols-1 gap-5" noValidate>
      {state.message && <Alert variant="destructive"><AlertDescription>{state.message}</AlertDescription></Alert>}
      <TextField id="name" label="Business name" autoComplete="organization" value={name} onChange={(e) => setName(e.target.value)} placeholder="Willow Studio" autoFocus error={state.errors?.name} />
      <TextField id="slug" label="Your booking link" before="schedulefa.st/" autoComplete="off" autoCapitalize="none" spellCheck={false} value={shownSlug} placeholder="willow-studio" error={state.errors?.slug} hint="You can change it later in Settings."
        onChange={(e) => { setSlugEdited(true); setSlug(typedLink(e.target.value)) }} />
      <Field id="timezone" label="Business time zone" error={state.errors?.timezone}>
        <TimeZoneSelect invalid={!!state.errors?.timezone} />
      </Field>
      <Button type="submit" size="lg" disabled={pending}>{pending ? 'Creating…' : 'Create business'}</Button>
    </form>
  )
}
