'use client'

import { startTransition, useActionState, useState } from 'react'
import { BusinessMark } from '@/components/business-mark'
import { ImageUpload } from '@/components/image-upload'
import { Choice } from '@/components/ui/choice'
import { Textarea } from '@/components/ui/textarea'
import { Field, TextField } from '@/components/ui/field'
import { SaveField } from '@/components/ui/save-field'
import { SaveRow } from '@/components/ui/save-row'
import type { WeeklyWindow } from '@/db/schema'
import { keepChoices } from '@/lib/forms'
import { DayRows, useDays } from '../../availability/forms'
import { saveOpeningHours, type OpeningHoursState } from './actions'

const WEEKDAYS_9_TO_5: WeeklyWindow[] = [1, 2, 3, 4, 5].map((day) => ({ day, start: 540, end: 1020 }))

export function OpeningHoursForm({ initial, businessName }: { initial: WeeklyWindow[] | null; businessName: string }) {
  const [state, action, pending] = useActionState<OpeningHoursState, FormData>(saveOpeningHours, {})
  const [mode, setMode] = useState<'none' | 'some'>(initial ? 'some' : 'none')
  const { days, update, toggle, weekly } = useDays(initial ?? WEEKDAYS_9_TO_5)
  return (
    <form action={action} onReset={keepChoices} className="grid grid-cols-1 gap-5">
      <input type="hidden" name="weekly" value={JSON.stringify(weekly)} />
      <fieldset className="grid gap-2 text-sm">
        <Choice type="radio" name="mode" value="none" checked={mode === 'none'} onChange={() => setMode('none')}>No limit: each person’s own hours decide</Choice>
        <Choice type="radio" name="mode" value="some" checked={mode === 'some'} onChange={() => setMode('some')}>{businessName} is only open at these times</Choice>
      </fieldset>
      {mode === 'some' && <DayRows days={days} update={update} toggle={toggle} offLabel="Closed" />}
      <SaveRow state={state} pending={pending} />
    </form>
  )
}

type Save = (state: OpeningHoursState, form: FormData) => Promise<OpeningHoursState>

export function BusinessLogoForm({ name, logoUrl, save }: { name: string; logoUrl: string | null; save: Save }) {
  return (
    <ImageUpload preview={<BusinessMark name={name} logoUrl={logoUrl} className="size-16 rounded-lg text-2xl" />} rounded="lg"
      field="logo" hasImage={Boolean(logoUrl)} save={save} keepAlpha label="logo" hint="Shown on your booking pages. A square JPG, PNG or WebP works best." />
  )
}

/** The booking link itself: schedulefa.st/<slug> (D-077). */
export function BookingLinkForm({ slug, save }: { slug: string; save: Save }) {
  return (
    <SaveField id="booking-link" name="slug" label="Booking link" value={slug} save={save} before="schedulefa.st/"
      clean={(typed) => typed.toLowerCase().replace(/[^a-z0-9-]/g, '-')} changedHint="Links you’ve already shared will keep working. They’ll go to your new one."
      autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={50} required />
  )
}

export function BusinessNameForm({ name, save }: { name: string; save: Save }) {
  return <SaveField id="business-name" name="name" label="Business name" value={name} save={save} autoComplete="organization" minLength={2} maxLength={80} required />
}

export function BusinessProfileForm({ initial, save, aboutHint = 'What you do, who you work with, and what to expect.' }: {
  aboutHint?: string
  initial: { about: string | null; websiteUrl: string | null; contactEmail: string | null }
  save: Save
}) {
  const [state, action, pending] = useActionState(save, {})
  // Submitted in a transition so React doesn't reset the fields to their old values after saving.
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    startTransition(() => action(form))
  }
  return (
    <form onSubmit={submit} className="grid grid-cols-1 gap-5">
      <Field id="business-about" label="About" hint="Up to 600 characters.">
        <Textarea id="business-about" name="about" defaultValue={initial.about ?? ''} maxLength={600} rows={4} placeholder={aboutHint} />
      </Field>
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <TextField id="business-website" name="websiteUrl" label="Website" type="text" inputMode="url" autoComplete="url" placeholder="example.com" defaultValue={initial.websiteUrl ?? ''} maxLength={200} />
        <TextField id="business-contact" name="contactEmail" label="Contact email" type="email" autoComplete="email" placeholder="hello@example.com" defaultValue={initial.contactEmail ?? ''} maxLength={254} />
      </div>
      <SaveRow state={state} pending={pending} />
    </form>
  )
}
