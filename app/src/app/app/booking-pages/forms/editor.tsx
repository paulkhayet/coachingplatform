'use client'

import { startTransition, useActionState, useEffect, useRef, useState, useTransition } from 'react'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Choice } from '@/components/ui/choice'
import { Field, FieldError, TextField } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { SaveRow } from '@/components/ui/save-row'
import { Textarea } from '@/components/ui/textarea'
import type { BookingQuestion, Destination, RouteCondition, RouteRule } from '@/db/schema'
import { bookingPath } from '@/lib/booking/links'
import { newQuestionId } from '@/lib/booking/questions'
import { byPosition, byWording, MAX_CONDITIONS, MAX_RULES, rulesAfter, testsFor } from '@/lib/booking/routing'
import type { RouteTarget } from '@/lib/booking/routing-forms'
import { pageSlugify } from '@/lib/booking/schemas'
import { QuestionsEditor } from '../questions-editor'
import { removeForm, type RoutingFormState } from './actions'
import { DestinationPicker, destinationOf, draftOf, type DraftDestination } from './destination'

export interface FormDefaults { name: string; slug: string; intro: string; askContact: boolean; questions: BookingQuestion[]; rules: RouteRule[]; fallback: Destination | null }

/** Its conditions point at choices by position while it's being edited (see byPosition). */
type DraftRule = Omit<RouteRule, 'to'> & { to: DraftDestination }

const isChoice = (q?: BookingQuestion) => q?.type === 'single' || q?.type === 'multiple'
const conditionOn = (q: BookingQuestion): RouteCondition => ({ question: q.id, test: testsFor(q)[0].value, values: [] })

export function RoutingFormEditor({ action, defaults, targets, businessSlug }: { action: (prev: RoutingFormState, formData: FormData) => Promise<RoutingFormState>; defaults: FormDefaults; targets: RouteTarget[]; businessSlug: string }) {
  const [state, formAction, pending] = useActionState<RoutingFormState, FormData>(action, {})
  const isNew = !defaults.slug
  const [name, setName] = useState(defaults.name)
  const [slug, setSlug] = useState(defaults.slug)
  const [slugEdited, setSlugEdited] = useState(!isNew)
  const [intro, setIntro] = useState(defaults.intro)
  const [askContact, setAskContact] = useState(defaults.askContact)
  const [questions, setQuestions] = useState(defaults.questions)
  const [rules, setRules] = useState<DraftRule[]>(() => byPosition(defaults.rules, defaults.questions).map((r) => ({ ...r, to: draftOf(r.to, targets) })))
  const [fallback, setFallback] = useState(() => draftOf(defaults.fallback, targets))
  const shownSlug = slugEdited ? slug : pageSlugify(name)
  const e = state.errors ?? {}
  const box = useRef<HTMLFormElement>(null)
  useEffect(() => {
    if (state.errors) box.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-slot="field-error"]')?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [state])

  const changeQuestions = (next: BookingQuestion[]) => {
    setRules(rulesAfter(rules, questions, next))
    setQuestions(next)
  }
  const change = (i: number, patch: Partial<DraftRule>) => setRules((now) => now.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  const move = (i: number, by: number) => setRules((now) => { const next = [...now]; [next[i], next[i + by]] = [next[i + by], next[i]]; return next })
  // A question without wording yet can't be chosen by name.
  const named = questions.filter((q) => q.label.trim())

  return (
    <form ref={box} className="grid grid-cols-1 gap-5" noValidate onSubmit={(ev) => {
      ev.preventDefault()
      const data = new FormData()
      data.set('form', JSON.stringify({ name, slug: shownSlug, intro, askContact, questions, rules: byWording(rules, questions).map((r) => ({ ...r, to: destinationOf(r.to) })), fallback: destinationOf(fallback) }))
      startTransition(() => formAction(data))
    }}>
      <Card>
        <CardContent className="@container grid grid-cols-1 gap-5">
          <div className="grid grid-cols-1 gap-5 @xl:grid-cols-2">
            <TextField id="name" label="Name" hint="Guests see this at the top." value={name} onChange={(ev) => setName(ev.target.value)} placeholder="Talk to our team" maxLength={100} error={e.name} autoFocus={isNew} />
            <TextField id="slug" label="Link" before={<span className="inline-block max-w-40 truncate align-bottom max-sm:max-w-44">{bookingPath(businessSlug)}/</span>} value={shownSlug} placeholder="talk-to-us" autoCapitalize="none" spellCheck={false} error={e.slug}
              hint={!isNew && shownSlug !== defaults.slug ? 'The old link will keep working. It’ll go to this one.' : undefined}
              onChange={(ev) => { setSlugEdited(true); setSlug(ev.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-')) }} />
          </div>
          <Field id="intro" label="Introduction" optional error={e.intro}>
            <Textarea id="intro" value={intro} onChange={(ev) => setIntro(ev.target.value)} rows={2} maxLength={1000} placeholder="Tell us a little about what you need, and we’ll find you the right person." />
          </Field>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Questions</CardTitle>
          <CardDescription>Keep it short. The answers go with the booking, so nobody has to ask again.</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4">
          <Choice checked={askContact} onChange={(ev) => setAskContact(ev.target.checked)} hint="You’ll know who answered even if they don’t book, and they won’t have to type it twice.">Ask for their name and email first</Choice>
          <QuestionsEditor questions={questions} onChange={changeQuestions} />
          {e.questions && <FieldError>{e.questions}</FieldError>}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Where guests go</CardTitle>
          <CardDescription>The first rule that fits is used.</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-5">
          {rules.map((rule, i) => (
            <div key={rule.id} role="group" aria-label={`Rule ${i + 1}`} className="grid grid-cols-1 gap-3 rounded-lg border p-3.5 sm:p-4">
              <div className="-mt-1 -mr-1.5 flex items-center gap-0.5">
                <h3 className="mr-auto text-sm font-semibold">Rule {i + 1}</h3>
                {rules.length > 1 && <>
                  <Button type="button" variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={`Move rule ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp /></Button>
                  <Button type="button" variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={`Move rule ${i + 1} down`} disabled={i === rules.length - 1} onClick={() => move(i, 1)}><ArrowDown /></Button>
                </>}
                <Button type="button" variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={`Remove rule ${i + 1}`} onClick={() => setRules(rules.filter((_, j) => j !== i))}><Trash2 /></Button>
              </div>
              <Conditions rule={rule} questions={named} onChange={(patch) => change(i, patch)} />
              <p className="border-t pt-3 text-sm font-medium">Send them to</p>
              <DestinationPicker label={`Where rule ${i + 1} sends guests`} value={rule.to} onChange={(to) => change(i, { to })} targets={targets} />
              {e[`rule-${i}`] && <FieldError>{e[`rule-${i}`]}</FieldError>}
            </div>
          ))}
          {rules.length < MAX_RULES && (
            <div className="grid justify-items-start gap-1.5">
              <Button type="button" variant="outline" size="sm" disabled={!named.length} onClick={() => setRules([...rules, { id: newQuestionId(), match: 'all', conditions: [conditionOn(named[0])], to: draftOf(null, targets) }])}><Plus /> Add a rule</Button>
              {!named.length && <p className="text-muted-foreground text-xs">Add a question first.</p>}
            </div>
          )}
          {e.rules && <FieldError>{e.rules}</FieldError>}
          <div className="grid grid-cols-1 gap-3 border-t pt-5">
            <h3 className="text-sm font-semibold">{rules.length ? 'Everyone else goes to' : 'Everyone goes to'}</h3>
            <DestinationPicker label="Where everyone else goes" value={fallback} onChange={setFallback} targets={targets} error={e.fallback} />
          </div>
        </CardContent>
      </Card>
      <SaveRow state={state} pending={pending} label={isNew ? 'Create form' : 'Save'} />
    </form>
  )
}

function Conditions({ rule, questions, onChange }: { rule: DraftRule; questions: BookingQuestion[]; onChange: (patch: Partial<DraftRule>) => void }) {
  const { conditions } = rule
  const set = (k: number, patch: Partial<RouteCondition>) => onChange({ conditions: conditions.map((c, j) => (j === k ? { ...c, ...patch } : c)) })
  return (
    <>
      {conditions.length > 1 ? (
        <label className="flex flex-wrap items-center gap-2 text-sm font-medium">If
          <NativeSelect value={rule.match} className="w-auto" onChange={(ev) => onChange({ match: ev.target.value as RouteRule['match'] })}>
            <option value="all">all of these are true</option>
            <option value="any">any of these is true</option>
          </NativeSelect>
        </label>
      ) : <p className="text-sm font-medium">If</p>}
      {conditions.map((c, k) => {
        const q = questions.find((x) => x.id === c.question)
        return (
          <div key={k} className="grid grid-cols-1 gap-2.5">
            <div className="flex items-start gap-2">
              <div className="grid min-w-0 flex-1 grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,11rem)]">
                <NativeSelect aria-label="Question" value={q ? c.question : ''} onChange={(ev) => { const next = questions.find((x) => x.id === ev.target.value); if (next) set(k, conditionOn(next)) }}>
                  {!q && <option value="" disabled>Choose a question</option>}
                  {questions.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
                </NativeSelect>
                {q && <NativeSelect aria-label="What to check" value={c.test} onChange={(ev) => set(k, { test: ev.target.value as RouteCondition['test'] })}>{testsFor(q).map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</NativeSelect>}
              </div>
              {conditions.length > 1 && <Button type="button" variant="ghost" size="icon-sm" className="text-muted-foreground mt-0.5" aria-label="Remove this condition" onClick={() => onChange({ conditions: conditions.filter((_, j) => j !== k) })}><Trash2 /></Button>}
            </div>
            {q && (isChoice(q) ? (
              <fieldset className="flex flex-wrap gap-x-5 gap-y-2.5 pl-1">
                <legend className="sr-only">Answers</legend>
                {q.options.map((o, n) => o.trim() && <Choice key={n} checked={c.values.includes(String(n))} onChange={(ev) => { const { checked } = ev.target; set(k, { values: checked ? [...c.values, String(n)] : c.values.filter((v) => v !== String(n)) }) }}>{o}</Choice>)}
              </fieldset>
            ) : <Input aria-label="What to look for" maxLength={200} value={c.values[0] ?? ''} onChange={(ev) => set(k, { values: [ev.target.value] })} />)}
          </div>
        )
      })}
      {conditions.length < MAX_CONDITIONS && questions.length > 0 && <Button type="button" variant="ghost" size="sm" className="text-primary -ml-2.5 justify-self-start" onClick={() => onChange({ conditions: [...conditions, conditionOn(questions.find((q) => !conditions.some((c) => c.question === q.id)) ?? questions[0])] })}><Plus /> {conditions.length ? 'Add another condition' : 'Add a condition'}</Button>}
    </>
  )
}

export function DeleteForm({ id }: { id: string }) {
  const [asking, setAsking] = useState(false)
  const [message, setMessage] = useState<string>()
  const [pending, start] = useTransition()
  if (!asking) return <Button type="button" variant="outline" className="justify-self-start" onClick={() => setAsking(true)}>Delete this form</Button>
  return (
    <div className="grid gap-3">
      <p className="text-sm">Delete it? Its link stops working, and the answers people gave are deleted too. Bookings stay, with the answers that came with them.</p>
      {message && <Alert variant="destructive"><AlertDescription>{message}</AlertDescription></Alert>}
      <div className="flex gap-2">
        <Button type="button" variant="destructive" disabled={pending} onClick={() => start(async () => setMessage((await removeForm(id))?.message))}>{pending ? 'Deleting…' : 'Delete'}</Button>
        <Button type="button" variant="ghost" onClick={() => setAsking(false)}>Keep</Button>
      </div>
    </div>
  )
}
