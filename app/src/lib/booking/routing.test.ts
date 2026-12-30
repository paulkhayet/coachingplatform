import { describe, expect, it } from 'vitest'
import type { BookingAnswer, BookingQuestion, RouteRule } from '@/db/schema'
import { byPosition, byWording, routingErrors, routingFormSchema, ruleFor, rulesAfter } from './routing'

const size: BookingQuestion = { id: 'size00', label: 'How many people work there?', type: 'single', options: ['1 to 50', 'More than 50'], required: true }
const needs: BookingQuestion = { id: 'needs0', label: 'What do you need?', type: 'multiple', options: ['Setup', 'Training', 'Support'], required: false }
const about: BookingQuestion = { id: 'about0', label: 'Anything else?', type: 'short', options: [], required: false }
const page = '11111111-1111-4111-8111-111111111111'
const lead = '22222222-2222-4222-8222-222222222222'
const said = (q: BookingQuestion, value: string | string[]): BookingAnswer => ({ questionId: q.id, label: q.label, value })
const rule = (id: string, conditions: RouteRule['conditions'], match: RouteRule['match'] = 'all'): RouteRule => ({ id, match, conditions, to: { kind: 'page', pageId: page, hostId: lead } })
const which = (rules: RouteRule[], ...answers: BookingAnswer[]) => ruleFor(rules, answers)?.id ?? 'fallback'

describe('routing forms (D-165)', () => {
  it('use the first rule that fits, and the fallback when none does', () => {
    const rules = [
      rule('large0', [{ question: size.id, test: 'any', values: ['More than 50'] }]),
      rule('train0', [{ question: needs.id, test: 'any', values: ['Training', 'Support'] }, { question: size.id, test: 'any', values: ['1 to 50'] }]),
    ]
    expect(which(rules, said(size, 'More than 50'), said(needs, ['Training']))).toBe('large0')
    expect(which(rules, said(size, '1 to 50'), said(needs, ['Setup', 'Support']))).toBe('train0')
    expect(which(rules, said(size, '1 to 50'))).toBe('fallback')
    expect(which([], said(size, '1 to 50'))).toBe('fallback')
    // A rule with nothing left in it isn't for everyone.
    expect(which([rule('empty0', [])], said(size, '1 to 50'))).toBe('fallback')
  })

  it('check what people type without minding capitals and spaces', () => {
    const has = [rule('typed0', [{ question: about.id, test: 'has', values: ['Acme  Corp'] }])]
    expect(which(has, said(about, 'I’m from ACME corp.'))).toBe('typed0')
    expect(which(has, said(about, 'Acme'))).toBe('fallback')
    expect(which(has)).toBe('fallback')
    expect(which([rule('exact0', [{ question: about.id, test: 'is', values: ['no'] }])], said(about, ' No '))).toBe('exact0')
    const not = [rule('nothi0', [{ question: about.id, test: 'lacks', values: ['spam'] }, { question: needs.id, test: 'none', values: ['Setup'] }])]
    expect(which(not)).toBe('nothi0')
    expect(which(not, said(about, 'Spam!'))).toBe('fallback')
    expect(which([{ ...not[0], match: 'any' }], said(about, 'Spam!'))).toBe('nothi0')
  })

  it('keep their rules when a choice is reworded, and drop what’s gone', () => {
    const three = { ...size, options: ['1 to 50', '51 to 500', 'More than 500'] }
    const rules = [rule('large0', [{ question: size.id, test: 'any', values: ['51 to 500', 'More than 500'] }, { question: about.id, test: 'has', values: ['x'] }])]
    const editing = byPosition(rules, [three, about])
    expect(byWording(editing, [three, about])).toEqual(rules)
    // Clearing the box to type something else, or passing through another choice's words, changes nothing.
    let [now, questions] = [editing, [three, about]]
    for (const words of ['', '1 to 50', 'Over 500']) {
      const next = [{ ...three, options: ['1 to 50', '51 to 500', words] }, about]
      now = rulesAfter(now, questions, next)
      questions = next
    }
    expect(byWording(now, questions)[0].conditions[0].values).toEqual(['51 to 500', 'Over 500'])
    const conditions = (after: BookingQuestion[]) => byWording(rulesAfter(editing, [three, about], after), after)[0].conditions
    expect(conditions([{ ...three, options: ['51 to 500', 'More than 500'] }, about])[0].values).toEqual(['51 to 500', 'More than 500'])
    expect(conditions([{ ...three, options: ['1 to 50', 'More than 500'] }, about])[0].values).toEqual(['More than 500'])
    expect(conditions([three])).toHaveLength(1)
    expect(conditions([{ ...three, type: 'short', options: [] }, about])[0]).toEqual({ question: size.id, test: 'has', values: [] })
  })

  it('say what’s missing, and where', () => {
    const form = { name: 'Talk to us', slug: 'talk-to-us', intro: '', askContact: true, questions: [size], rules: [rule('large0', [{ question: size.id, test: 'any', values: ['More than 50'] }])], fallback: { kind: 'url', url: 'example.com/plans' } }
    expect(routingFormSchema.parse(form).fallback).toEqual({ kind: 'url', url: 'https://example.com/plans' })
    const errors = (change: object) => routingErrors(routingFormSchema.safeParse({ ...form, ...change }).error!)
    expect(errors({ questions: [], rules: [] })).toEqual({ questions: 'Ask at least one question' })
    expect(errors({ rules: [form.rules[0], rule('other0', [{ question: 'gone00', test: 'any', values: ['x'] }])] })).toEqual({ 'rule-1': 'Choose a question' })
    expect(errors({ rules: [rule('other0', [{ question: size.id, test: 'any', values: ['12'] }])] })).toEqual({ 'rule-0': 'Choose from the answers to this question' })
    expect(errors({ rules: [rule('other0', [{ question: size.id, test: 'has', values: ['12'] }])] })).toEqual({ 'rule-0': 'Choose what to check' })
    for (const url of ['http://example.com', 'javascript:alert(1)', '']) expect(errors({ fallback: { kind: 'url', url } })).toHaveProperty('fallback')
  })
})
