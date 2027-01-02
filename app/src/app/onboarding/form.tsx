'use client'

import { useActionState, useState } from 'react'
import { LinkIsFree, typedLink, useLinkCheck } from '@/components/link-check'
import { TimeZoneSelect } from '@/components/time-zone-select'
import { Button } from '@/components/ui/button'
import { Field, TextField } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { slugify } from '@/lib/validation'
import type { WantedPlan } from '@/lib/billing/wanted-plan'
import { createBusiness, createPersonalAccount, type OnboardingState } from './actions'

/** The plan they came to buy (D-190), for the form to carry. */
const Wanted = ({ wanted }: { wanted: WantedPlan | null }) => wanted && (wanted.plan === 'pro' ? <input type="hidden" name="plan" value="pro" /> : <input type="hidden" name="team" value={wanted.size} />)

/**
 * `suggested` is the link they asked for on the home page (D-183), or a free one based on their name, worked out by the server. `savedZone` is set for
 * someone who already has weekly hours, from working at a business.
 */
export function PersonalAccountForm({ name: startName, suggested, savedZone, wanted }: { name: string; suggested: string; savedZone?: string; wanted: WantedPlan | null }) {
  const [state, action, pending] = useActionState<OnboardingState, FormData>(createPersonalAccount, {})
  const [name, setName] = useState(startName)
  const [slug, setSlug] = useState(suggested)
  const [slugEdited, setSlugEdited] = useState(Boolean(suggested))
  const shownSlug = slugEdited ? slug : slugify(name)
  const { problem } = useLinkCheck(shownSlug)
  const submittedError = state.values?.slug === shownSlug ? state.errors?.slug : undefined
  // Someone can take it after we said it was free, so what pressing the button found out comes first.
  const slugError = submittedError ?? problem

  return (
    <form action={action} className="grid grid-cols-1 gap-5" noValidate>
      <Wanted wanted={wanted} />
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
      <Button type="submit" size="lg" disabled={pending}>{pending ? (wanted ? 'Opening checkout…' : 'Creating your link…') : wanted ? 'Continue to payment' : 'Create my link'}</Button>
    </form>
  )
}

export function BusinessForm({ wanted }: { wanted: WantedPlan | null }) {
  const [state, action, pending] = useActionState<OnboardingState, FormData>(createBusiness, {})
  const [name, setName] = useState(state.values?.name ?? '')
  const [slug, setSlug] = useState(state.values?.slug ?? '')
  const [slugEdited, setSlugEdited] = useState(false)
  const shownSlug = slugEdited ? slug : slugify(name)

  return (
    <form action={action} className="grid grid-cols-1 gap-5" noValidate>
      <Wanted wanted={wanted} />
      {state.message && <Alert variant="destructive"><AlertDescription>{state.message}</AlertDescription></Alert>}
      <TextField id="name" label="Business name" autoComplete="organization" value={name} onChange={(e) => setName(e.target.value)} placeholder="Willow Studio" autoFocus error={state.errors?.name} />
      <TextField id="slug" label="Your booking link" before="schedulefa.st/" autoComplete="off" autoCapitalize="none" spellCheck={false} value={shownSlug} placeholder="willow-studio" error={state.errors?.slug} hint="You can change it later in Settings."
        onChange={(e) => { setSlugEdited(true); setSlug(typedLink(e.target.value)) }} />
      <Field id="timezone" label="Business time zone" error={state.errors?.timezone}>
        <TimeZoneSelect invalid={!!state.errors?.timezone} />
      </Field>
      <Button type="submit" size="lg" disabled={pending}>{pending ? (wanted ? 'Opening checkout…' : 'Creating…') : wanted ? 'Continue to payment' : 'Create business'}</Button>
    </form>
  )
}
