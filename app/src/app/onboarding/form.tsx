'use client'

import { useActionState, useEffect, useState } from 'react'
import { CircleCheck } from 'lucide-react'
import { TimeZoneSelect } from '@/components/time-zone-select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { slugify } from '@/lib/validation'
import { checkLink, createBusiness, createPersonalAccount, type OnboardingState } from './actions'

const toSlug = (typed: string) => typed.toLowerCase().replace(/[^a-z0-9-]/g, '-')

/**
 * `suggested` is a free link based on the person's name, worked out by the server. `savedZone` is set for
 * someone who already has weekly hours, from working at a business.
 */
export function PersonalAccountForm({ name: startName, suggested, savedZone }: { name: string; suggested: string; savedZone?: string }) {
  const [state, action, pending] = useActionState<OnboardingState, FormData>(createPersonalAccount, {})
  const [name, setName] = useState(startName)
  const [slug, setSlug] = useState(suggested)
  const [slugEdited, setSlugEdited] = useState(Boolean(suggested))
  const shownSlug = slugEdited ? slug : slugify(name)
  // The answer is kept with the link it was about, so an old answer never shows against a new link.
  const [checked, setChecked] = useState<{ slug: string; problem: string | null } | null>(null)
  useEffect(() => {
    if (shownSlug.length < 3) return
    let current = true
    const timer = setTimeout(() => {
      checkLink(shownSlug).then((problem) => { if (current) setChecked({ slug: shownSlug, problem }) }).catch(() => undefined)
    }, 400)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [shownSlug])
  const live = checked?.slug === shownSlug ? checked : null
  const submittedError = state.values?.slug === shownSlug ? state.errors?.slug : undefined
  const slugError = live ? live.problem : submittedError

  return (
    <form action={action} className="grid gap-5" noValidate>
      {state.message && <Alert variant="destructive"><AlertDescription>{state.message}</AlertDescription></Alert>}
      <div className="grid gap-1.5">
        <Label htmlFor="name">Your name</Label>
        <Input id="name" name="name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Alex Rivera" aria-invalid={!!state.errors?.name} autoFocus={!startName} />
        {state.errors?.name ? <p className="text-destructive text-xs">{state.errors.name}</p> : <p className="text-muted-foreground text-xs">Shown to the people who book with you.</p>}
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="slug">Your link</Label>
        <div className="flex items-center gap-1.5">
          <span className="text-muted-foreground shrink-0 text-sm">schedulefa.st/</span>
          <Input id="slug" name="slug" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={50} value={shownSlug} placeholder="alex-rivera" aria-invalid={!!slugError} aria-describedby="slug-note"
            onChange={(e) => { setSlugEdited(true); setSlug(toSlug(e.target.value)) }} />
        </div>
        <p id="slug-note" aria-live="polite" className={slugError ? 'text-destructive text-xs' : 'text-muted-foreground text-xs'}>
          {slugError ?? (live ? <span className="text-success inline-flex items-center gap-1"><CircleCheck className="size-3.5" /> This link is yours if you want it</span> : 'You can change it later in Settings.')}
        </p>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="timezone">Your time zone</Label>
        <TimeZoneSelect defaultValue={savedZone} invalid={!!state.errors?.timezone} />
        {state.errors?.timezone ? <p className="text-destructive text-xs">{state.errors.timezone}</p> : <p className="text-muted-foreground text-xs">{savedZone ? 'People can book you in the weekly hours you’ve already set.' : 'People can book you weekdays, 9 to 5. You can change your hours any time.'}</p>}
      </div>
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
    <form action={action} className="grid gap-5" noValidate>
      {state.message && <Alert variant="destructive"><AlertDescription>{state.message}</AlertDescription></Alert>}
      <div className="grid gap-1.5">
        <Label htmlFor="name">Business name</Label>
        <Input id="name" name="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Willow Studio" aria-invalid={!!state.errors?.name} autoFocus />
        {state.errors?.name && <p className="text-destructive text-xs">{state.errors.name}</p>}
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="slug">Your booking link</Label>
        <div className="flex items-center gap-1.5">
          <span className="text-muted-foreground shrink-0 text-sm">schedulefa.st/</span>
          <Input id="slug" name="slug" value={shownSlug} placeholder="willow-studio" aria-invalid={!!state.errors?.slug}
            onChange={(e) => { setSlugEdited(true); setSlug(toSlug(e.target.value)) }} />
        </div>
        {state.errors?.slug ? <p className="text-destructive text-xs">{state.errors.slug}</p> : <p className="text-muted-foreground text-xs">Guests use this link to book with you. You can change it later in Settings.</p>}
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="timezone">Business time zone</Label>
        <TimeZoneSelect invalid={!!state.errors?.timezone} />
        {state.errors?.timezone && <p className="text-destructive text-xs">{state.errors.timezone}</p>}
      </div>
      <Button type="submit" size="lg" disabled={pending}>{pending ? 'Creating…' : 'Create business'}</Button>
    </form>
  )
}
