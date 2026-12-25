'use client'

import { startTransition, useActionState, useState } from 'react'
import { BusinessMark } from '@/components/business-mark'
import { ImageUpload } from '@/components/image-upload'
import { Choice } from '@/components/ui/choice'
import { Textarea } from '@/components/ui/textarea'
import { FormMessage } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { WeeklyWindow } from '@/db/schema'
import { DayRows, useDays } from '../../availability/forms'
import { saveOpeningHours, type OpeningHoursState } from './actions'

const WEEKDAYS_9_TO_5: WeeklyWindow[] = [1, 2, 3, 4, 5].map((day) => ({ day, start: 540, end: 1020 }))

export function OpeningHoursForm({ initial, businessName }: { initial: WeeklyWindow[] | null; businessName: string }) {
  const [state, action, pending] = useActionState<OpeningHoursState, FormData>(saveOpeningHours, {})
  const [mode, setMode] = useState<'none' | 'some'>(initial ? 'some' : 'none')
  const { days, update, weekly } = useDays(initial ?? WEEKDAYS_9_TO_5)
  return (
    <form action={action} className="grid gap-5">
      <input type="hidden" name="weekly" value={JSON.stringify(weekly)} />
      <FormMessage state={state} />
      <fieldset className="grid gap-2 text-sm">
        <Choice type="radio" name="mode" value="none" checked={mode === 'none'} onChange={() => setMode('none')}>No limit: each person’s own hours decide</Choice>
        <Choice type="radio" name="mode" value="some" checked={mode === 'some'} onChange={() => setMode('some')}>{businessName} is only open at these times</Choice>
      </fieldset>
      {mode === 'some' && <DayRows days={days} update={update} offLabel="Closed" />}
      <Button type="submit" className="justify-self-start" disabled={pending}>{pending ? 'Saving…' : 'Save opening hours'}</Button>
    </form>
  )
}

export function ReservationSettingsForm({ initial, save }: {
  initial: { enabled: boolean; reminder: number | null; cutoff: number | null }
  save: (state: OpeningHoursState, form: FormData) => Promise<OpeningHoursState>
}) {
  const [state, action, pending] = useActionState(save, {})
  const [enabled, setEnabled] = useState(initial.enabled)
  const [reminder, setReminder] = useState(initial.reminder?.toString() ?? '')
  const [cutoff, setCutoff] = useState(initial.cutoff?.toString() ?? '')
  // Submit through a transition rather than `action={...}`: React resets a form after an action prop runs,
  // which unticks the controlled checkbox on screen while its state stays on, so a second save turned it off.
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    startTransition(() => action(form))
  }
  return (
    <form onSubmit={submit} className="grid gap-4">
      <Choice name="advanceReservations" checked={enabled} onChange={(event) => setEnabled(event.target.checked)}>Allow reservations before payment</Choice>
      <div className="grid max-w-lg gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="payment-reminder-hours">Remind before session (hours)</Label>
          <Input id="payment-reminder-hours" name="paymentReminderHours" type="number" min={1} max={720} step={1}
            value={reminder} onChange={(event) => setReminder(event.target.value)} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="unpaid-cancellation-hours">Cancel before session (hours)</Label>
          <Input id="unpaid-cancellation-hours" name="unpaidCancellationHours" type="number" min={1} max={720} step={1}
            value={cutoff} onChange={(event) => setCutoff(event.target.value)} />
        </div>
      </div>
      <p className="text-muted-foreground text-xs">Leave either field blank to turn it off. Payment reminders go to the selected client or guardian. These settings apply to new reservations.</p>
      <FormMessage state={state} />
      <Button type="submit" className="justify-self-start" disabled={pending}>{pending ? 'Saving…' : 'Save reservation settings'}</Button>
    </form>
  )
}

function Feedback({ state }: { state: OpeningHoursState }) {
  return <FormMessage state={state} />
}

export function BusinessLogoForm({ name, logoUrl, save }: {
  name: string
  logoUrl: string | null
  save: (state: OpeningHoursState, form: FormData) => Promise<OpeningHoursState>
}) {
  return (
    <div className="grid gap-1.5">
      <p className="text-sm font-medium">Logo</p>
      <ImageUpload preview={<BusinessMark name={name} logoUrl={logoUrl} className="size-16 rounded-lg text-2xl" />} rounded="lg"
        field="logo" hasImage={Boolean(logoUrl)} save={save} keepAlpha label="logo"
        hint="Click the logo or the button to choose an image. A square JPG, PNG, or WebP works best; it’s shown on your booking pages." />
    </div>
  )
}

/** The booking link itself: schedulefa.st/<slug> (D-077). */
export function BookingLinkForm({ slug, save }: {
  slug: string
  save: (state: OpeningHoursState, form: FormData) => Promise<OpeningHoursState>
}) {
  const [state, action, pending] = useActionState(save, {})
  const [value, setValue] = useState(slug)
  return (
    <form action={action} className="grid gap-3">
      <div className="grid gap-1.5">
        <Label htmlFor="booking-link">Booking link</Label>
        <div className="flex max-w-md items-center gap-1.5">
          <span className="text-muted-foreground shrink-0 text-sm">schedulefa.st/</span>
          <Input id="booking-link" name="slug" value={value} autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={50} required
            onChange={(event) => setValue(event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))} />
        </div>
        {value !== slug && <p className="text-muted-foreground text-xs">Links you’ve already shared will keep working. They’ll go to your new one.</p>}
      </div>
      <Feedback state={state} />
      <Button type="submit" variant="outline" className="justify-self-start" disabled={pending || value === slug}>{pending ? 'Saving…' : 'Save link'}</Button>
    </form>
  )
}

export function BusinessProfileForm({ initial, save, aboutHint = 'What you do, who you work with, and what to expect.' }: {
  aboutHint?: string
  initial: { about: string | null; websiteUrl: string | null; contactEmail: string | null }
  save: (state: OpeningHoursState, form: FormData) => Promise<OpeningHoursState>
}) {
  const [state, action, pending] = useActionState(save, {})
  // Submitted in a transition so React doesn't reset the fields to their old values after saving.
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    startTransition(() => action(form))
  }
  return (
    <form onSubmit={submit} className="grid gap-4">
      <div className="grid gap-1.5">
        <Label htmlFor="business-about">About</Label>
        <Textarea id="business-about" name="about" defaultValue={initial.about ?? ''} maxLength={600} rows={4}
          placeholder={aboutHint} />
        <p className="text-muted-foreground text-xs">Shown on your booking pages. Up to 600 characters.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="business-website">Website</Label>
          <Input id="business-website" name="websiteUrl" type="text" inputMode="url" autoComplete="url" placeholder="example.com" defaultValue={initial.websiteUrl ?? ''} maxLength={200} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="business-contact">Contact email</Label>
          <Input id="business-contact" name="contactEmail" type="email" autoComplete="email" placeholder="hello@example.com" defaultValue={initial.contactEmail ?? ''} maxLength={254} />
        </div>
      </div>
      <Feedback state={state} />
      <Button type="submit" className="justify-self-start" disabled={pending}>{pending ? 'Saving…' : 'Save profile'}</Button>
    </form>
  )
}

export function BusinessNameForm({ name, save }: {
  name: string
  save: (state: OpeningHoursState, form: FormData) => Promise<OpeningHoursState>
}) {
  const [state, action, pending] = useActionState(save, {})
  const [value, setValue] = useState(name)
  return (
    <form action={action} className="grid gap-3">
      <div className="grid max-w-sm gap-1.5">
        <Label htmlFor="business-name">Business name</Label>
        <Input id="business-name" name="name" autoComplete="organization" value={value} onChange={(event) => setValue(event.target.value)}
          minLength={2} maxLength={80} required />
      </div>
      <FormMessage state={state} />
      <Button type="submit" variant="outline" className="justify-self-start" disabled={pending || name === value}>{pending ? 'Saving…' : 'Save business name'}</Button>
    </form>
  )
}
