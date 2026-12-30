'use client'

import { useState, useTransition } from 'react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Choice } from '@/components/ui/choice'
import { PARTS, PART_NAMES, type TemplatePart } from '@/lib/booking/template-parts'
import { removeTemplate } from './actions'

type Named = { id: string; name: string }

/** Who gets a template, and what stays the same for all of them (D-157). */
export function TemplateChoices({ groups, people, chosen, everyone: startsWithEveryone, locked }: { groups: Named[]; people: Named[]; /** Group and membership ids. */ chosen: string[]; everyone: boolean; locked: TemplatePart[] }) {
  const [everyone, setEveryone] = useState(startsWithEveryone)
  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Who gets it</CardTitle>
          <CardDescription>Each person gets their own copy, with a link of their own.</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4">
          <Choice name="everyone" checked={everyone} onChange={(ev) => setEveryone(ev.target.checked)} hint="Whoever joins the team later gets one too.">Everyone who takes bookings</Choice>
          {/* Kept while everyone gets it, in case that changes. */}
          <div hidden={everyone} className={everyone ? undefined : 'grid grid-cols-1 gap-5 border-t pt-4'}>
            {groups.length > 0 && <Pick title="Groups" name="groups" options={groups} chosen={chosen} hint="Whoever joins a group later gets one too." />}
            <Pick title="People" name="people" options={people} chosen={chosen} />
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>What stays the same for everyone</CardTitle>
          <CardDescription>Change one of these here, and it changes for everyone at once. The rest starts out like this, and each person can change their own.</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {PART_NAMES.map((part) => <Choice key={part} name="locked" value={part} defaultChecked={locked.includes(part)}>{PARTS[part].label}</Choice>)}
        </CardContent>
      </Card>
    </>
  )
}

function Pick({ title, name, options, chosen, hint }: { title: string; name: string; options: Named[]; chosen: string[]; hint?: string }) {
  return (
    <fieldset className="grid grid-cols-1 gap-3">
      <legend className="mb-3 text-sm leading-none font-medium">{title}</legend>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {options.map((o) => <Choice key={o.id} name={name} value={o.id} defaultChecked={chosen.includes(o.id)} className="break-words">{o.name}</Choice>)}
      </div>
      {hint && <p className="text-muted-foreground text-xs">{hint}</p>}
    </fieldset>
  )
}

export function DeleteTemplate({ id, copies }: { id: string; copies: number }) {
  const [asking, setAsking] = useState(false)
  const [message, setMessage] = useState<string>()
  const [pending, start] = useTransition()
  if (!asking) return <Button type="button" variant="outline" className="justify-self-start" onClick={() => setAsking(true)}>Delete template</Button>
  return (
    <div className="grid gap-3">
      <p className="text-sm">Delete this template? {copies > 0 ? 'The people who got it keep their event types and links, and can change all of it from then on.' : 'Nobody has it.'}</p>
      {message && <Alert variant="destructive"><AlertDescription>{message}</AlertDescription></Alert>}
      <div className="flex gap-2">
        <Button type="button" variant="destructive" disabled={pending} onClick={() => start(async () => setMessage((await removeTemplate(id))?.message))}>{pending ? 'Deleting…' : 'Delete'}</Button>
        <Button type="button" variant="ghost" onClick={() => setAsking(false)}>Keep</Button>
      </div>
    </div>
  )
}
