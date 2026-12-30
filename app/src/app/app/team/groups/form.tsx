'use client'

import { useActionState, useState, useTransition } from 'react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Choice } from '@/components/ui/choice'
import { Field, Hint, TextField } from '@/components/ui/field'
import { SaveRow } from '@/components/ui/save-row'
import { Textarea } from '@/components/ui/textarea'
import { bookingPath } from '@/lib/booking/links'
import { pageSlugify } from '@/lib/booking/schemas'
import { keepChoices } from '@/lib/forms'
import { deleteGroup, type GroupState } from './actions'

export interface GroupDefaults {
  name: string
  slug: string
  about: string
  people: string[]
  /** Which of them run it (D-154). */
  leads: string[]
  types: string[]
}

/** A group's name, page, people and event types (D-152). Whoever only runs the group chooses its people, but not who else runs it. */
export function GroupForm({ action, defaults, businessSlug, people, types, label, manages }: {
  action: (prev: GroupState, formData: FormData) => Promise<GroupState>
  defaults: GroupDefaults
  businessSlug: string
  /** `runsAnyway`: an owner or administrator of the business. */
  people: { id: string; name: string; runsAnyway: boolean }[]
  types: { id: string; title: string; note?: string }[]
  label: string
  /** They run the business, not just this group. */
  manages: boolean
}) {
  const [state, formAction, pending] = useActionState<GroupState, FormData>(action, {})
  const [name, setName] = useState(defaults.name)
  const [slug, setSlug] = useState(defaults.slug)
  const [slugEdited, setSlugEdited] = useState(Boolean(defaults.slug))
  const [inIt, setInIt] = useState<ReadonlySet<string>>(new Set(defaults.people))
  const shownSlug = slugEdited ? slug : pageSlugify(name)
  const e = state.errors ?? {}
  return (
    <form action={formAction} onReset={keepChoices} className="grid grid-cols-1 gap-5" noValidate>
      <Card>
        <CardContent className="@container grid grid-cols-1 gap-5">
          <div className="grid grid-cols-1 gap-5 @xl:grid-cols-2">
            <TextField id="name" label="Name" value={name} onChange={(ev) => setName(ev.target.value)} placeholder="Sales" maxLength={60} error={e.name} autoFocus={!defaults.name} />
            <TextField id="slug" label="Link" before={<span className="inline-block max-w-40 truncate align-bottom max-sm:max-w-44">{bookingPath(businessSlug)}/</span>} value={shownSlug} placeholder="sales" autoCapitalize="none" spellCheck={false} error={e.slug}
              hint={defaults.slug && shownSlug !== defaults.slug ? 'The old link will keep working. It’ll go to this one.' : undefined}
              onChange={(ev) => { setSlugEdited(true); setSlug(ev.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-')) }} />
          </div>
          <Field id="about" label="About" optional error={e.about} hint="Guests see this on the group’s page.">
            <Textarea id="about" name="about" defaultValue={defaults.about} rows={2} maxLength={600} placeholder="Talk to us about plans and pricing." />
          </Field>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>People</CardTitle>
          <CardDescription>Someone can be in several groups.</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-3">
          <ul className="grid grid-cols-1 gap-3">
            {people.map((p) => {
              const runs = defaults.leads.includes(p.id)
              return (
                <li key={p.id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
                  <Choice name="people" value={p.id} checked={inIt.has(p.id)} disabled={!manages && runs} hint={!manages && runs ? 'Runs this group' : undefined}
                    onChange={(ev) => { const { checked } = ev.target; setInIt((now) => new Set(checked ? [...now, p.id] : [...now].filter((id) => id !== p.id))) }}>{p.name}</Choice>
                  {manages && inIt.has(p.id) && !p.runsAnyway && <Choice name="leads" value={p.id} defaultChecked={runs} className="max-sm:ml-6.5">Group administrator</Choice>}
                </li>
              )
            })}
          </ul>
          {manages && <Hint>Group administrators run just this group: its people, its page and its event types. They can’t invite anyone, or change anything else.</Hint>}
        </CardContent>
      </Card>
      {manages && <Card>
        <CardHeader>
          <CardTitle>Event types</CardTitle>
          <CardDescription>These are listed on the group’s page, and in Analytics for the group. Each one can be in one group.</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {types.length ? types.map((t) => <Choice key={t.id} name="types" value={t.id} defaultChecked={defaults.types.includes(t.id)} hint={t.note}>{t.title}</Choice>)
            : <p className="text-muted-foreground text-sm">There are no event types yet. You can put one in this group when you make it.</p>}
        </CardContent>
      </Card>}
      <SaveRow state={state} pending={pending} label={label} />
    </form>
  )
}

/** Its people and event types stay, so one more click is enough. */
export function DeleteGroup({ id, name }: { id: string; name: string }) {
  const [asking, setAsking] = useState(false)
  const [message, setMessage] = useState<string>()
  const [pending, start] = useTransition()
  if (!asking) return <Button type="button" variant="outline" className="justify-self-start" onClick={() => setAsking(true)}>Delete {name}</Button>
  return (
    <div className="grid gap-3">
      <p className="text-sm">Delete {name}? Its page stops working. Its people and event types stay as they are.</p>
      {message && <Alert variant="destructive"><AlertDescription>{message}</AlertDescription></Alert>}
      <div className="flex gap-2">
        <Button type="button" variant="destructive" disabled={pending} onClick={() => start(async () => setMessage((await deleteGroup(id))?.message))}>{pending ? 'Deleting…' : 'Delete'}</Button>
        <Button type="button" variant="ghost" onClick={() => setAsking(false)}>Keep</Button>
      </div>
    </div>
  )
}
