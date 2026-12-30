import { z } from 'zod'
import type { BookingAnswer, BookingQuestion, Destination, RouteCondition, RouteRule } from '@/db/schema'
import { webAddress } from './after-booking'
import { questionsSchema } from './questions'
import { PAGE_SLUG_PATTERN } from './schemas'

// Routing forms (D-165): a guest answers a few questions, and the first rule that fits says where they go. Everyone
// else goes to the form's fallback. Pure, so it can be tested.

export const MAX_RULES = 20
export const MAX_CONDITIONS = 10
export const MAX_MESSAGE = 1000

const isChoice = (q: Pick<BookingQuestion, 'type'>) => q.type === 'single' || q.type === 'multiple'

/** What a rule can check about each kind of question. */
export function testsFor(q: Pick<BookingQuestion, 'type'>): { value: RouteCondition['test']; label: string }[] {
  if (q.type === 'single') return [{ value: 'any', label: 'is any of' }, { value: 'none', label: 'isn’t any of' }]
  if (q.type === 'multiple') return [{ value: 'any', label: 'includes any of' }, { value: 'none', label: 'doesn’t include' }]
  return [{ value: 'has', label: 'contains' }, { value: 'lacks', label: 'doesn’t contain' }, { value: 'is', label: 'is exactly' }]
}

/** The same words however they were typed. */
const plain = (text: string) => text.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase()

/** An unanswered question has nothing in it, so “isn’t any of” and “doesn’t contain” are true of it. */
function holds({ question, test, values }: RouteCondition, answers: BookingAnswer[]) {
  const value = answers.find((a) => a.questionId === question)?.value ?? []
  const given = [value].flat()
  if (test === 'any') return given.some((v) => values.includes(v))
  if (test === 'none') return !given.some((v) => values.includes(v))
  const typed = plain(given.join(' '))
  const wanted = plain(values[0] ?? '')
  if (test === 'is') return typed === wanted
  return typed.includes(wanted) === (test === 'has')
}

/** The rule that decides, or null for the fallback. */
export function ruleFor(rules: RouteRule[], answers: BookingAnswer[]): RouteRule | null {
  return rules.find((r) => r.conditions.length > 0 && (r.match === 'any' ? r.conditions.some((c) => holds(c, answers)) : r.conditions.every((c) => holds(c, answers)))) ?? null
}

// While a form is being edited, rules point at a question's choices by position ("0", "1"), so a choice can be reworded
// without its rules losing track of it.

type WithConditions = Pick<RouteRule, 'conditions'>
const mapValues = <R extends WithConditions>(rules: R[], questions: BookingQuestion[], to: (q: BookingQuestion, value: string) => string | undefined): R[] =>
  rules.map((rule) => ({
    ...rule,
    conditions: rule.conditions.map((c) => {
      const q = questions.find((x) => x.id === c.question)
      return q && isChoice(q) ? { ...c, values: c.values.flatMap((v) => to(q, v) ?? []) } : c
    }),
  }))

export const byPosition = <R extends WithConditions>(rules: R[], questions: BookingQuestion[]) => mapValues(rules, questions, (q, v) => (q.options.includes(v) ? String(q.options.indexOf(v)) : undefined))
export const byWording = <R extends WithConditions>(rules: R[], questions: BookingQuestion[]) => mapValues(rules, questions, (q, v) => q.options[Number(v)])

/** The same rules, by position, after someone changes the questions. What's gone leaves them. */
export function rulesAfter<R extends WithConditions>(rules: R[], before: BookingQuestion[], after: BookingQuestion[]): R[] {
  return rules.map((rule) => ({
    ...rule,
    conditions: rule.conditions.flatMap((c) => {
      const [was, is] = [before, after].map((list) => list.find((q) => q.id === c.question))
      if (!is) return []
      if (!was || was === is || (!isChoice(was) && !isChoice(is))) return [c]
      if (isChoice(was) !== isChoice(is)) return [{ question: c.question, test: testsFor(is)[0].value, values: [] }]
      if (is.options.length >= was.options.length) return [c]
      const gone = was.options.findIndex((o, i) => o !== is.options[i])
      return [{ ...c, values: c.values.flatMap((v) => (Number(v) === gone ? [] : [String(Number(v) - (Number(v) > gone ? 1 : 0))])) }]
    }),
  }))
}

// ── Saving one ───────────────────────────────────────────────────────────────────────────────────────

const destination = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('page'), pageId: z.uuid('Choose an event type'), hostId: z.uuid('Choose a person').optional() }),
  z.object({ kind: z.literal('message'), text: z.string().trim().min(1, 'Write the message guests will see').max(MAX_MESSAGE, `Keep the message under ${MAX_MESSAGE} characters`) }),
  z.object({
    kind: z.literal('url'),
    url: z.string().max(500, 'Use at most 500 characters for a web address').transform((text, ctx) => {
      const url = webAddress(text)
      if (url) return url
      ctx.addIssue({ code: 'custom', message: 'Enter a secure web address, like example.com/plans' })
      return z.NEVER
    }),
  }),
])

const rule = z.object({
  id: z.string().regex(/^[a-z0-9]{6,24}$/),
  match: z.enum(['all', 'any']),
  conditions: z.array(z.object({ question: z.string(), test: z.enum(['any', 'none', 'has', 'lacks', 'is']), values: z.array(z.string().trim().max(200)).max(20).transform((v) => v.filter(Boolean)) }))
    .min(1, 'Say when this rule is used').max(MAX_CONDITIONS, `Use at most ${MAX_CONDITIONS} conditions in a rule`),
  to: destination,
})

export const routingFormSchema = z.object({
  name: z.string().trim().min(2, 'Give the form a name').max(100, 'Keep the name under 100 characters'),
  slug: z.string().trim().toLowerCase().regex(PAGE_SLUG_PATTERN, 'Use lowercase letters, numbers and dashes, starting and ending with a letter or number'),
  intro: z.string().trim().max(1000, 'Keep this under 1,000 characters').transform((v) => v || null),
  askContact: z.boolean(),
  questions: questionsSchema.min(1, 'Ask at least one question'),
  rules: z.array(rule).max(MAX_RULES, `Use at most ${MAX_RULES} rules`),
  fallback: destination,
}).superRefine((form, ctx) => {
  form.rules.forEach((r, i) => r.conditions.forEach((c, k) => {
    const wrong = (message: string) => ctx.addIssue({ code: 'custom', path: ['rules', i, 'conditions', k], message })
    const q = form.questions.find((x) => x.id === c.question)
    if (!q) return wrong('Choose a question')
    if (!testsFor(q).some((t) => t.value === c.test)) return wrong('Choose what to check')
    if (!c.values.length) return wrong(isChoice(q) ? 'Choose at least one answer' : 'Type what to look for')
    if (isChoice(q) && c.values.some((v) => !q.options.includes(v))) return wrong('Choose from the answers to this question')
  }))
})

export type RoutingFormInput = z.infer<typeof routingFormSchema>

/** What's wrong, by where: a field's name, `rule-0`, `fallback`. The first problem in each place is enough. */
export function routingErrors(error: z.ZodError): Record<string, string> {
  const errors: Record<string, string> = {}
  for (const { path, message } of error.issues) {
    const where = path[0] === 'rules' && typeof path[1] === 'number' ? `rule-${path[1]}` : String(path[0] ?? 'form')
    errors[where] ??= message
  }
  return errors
}
