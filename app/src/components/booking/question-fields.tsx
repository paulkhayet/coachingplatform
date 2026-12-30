import { Choice } from '@/components/ui/choice'
import { Field, FieldError, Optional } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import type { BookingQuestion } from '@/db/schema'

/** The host's own questions, on an event type and on a routing form (D-165). `values` is what the guest answered before a mistake. */
export function QuestionFields({ questions, values, errors }: { questions: BookingQuestion[]; values?: Record<string, string | string[]>; errors: Record<string, string | undefined> }) {
  return questions.map((q) => {
    const field = `q_${q.id}`
    const error = errors[field]
    const given = [values?.[field] ?? []].flat()
    const wrong = { 'aria-invalid': error ? true : undefined, 'aria-describedby': error ? `${field}-note` : undefined }
    if (q.type === 'short' || q.type === 'paragraph') {
      return (
        <Field key={q.id} id={field} label={q.label} optional={!q.required} error={error}>
          {q.type === 'short'
            ? <Input id={field} name={field} maxLength={200} defaultValue={given[0] ?? ''} {...wrong} />
            : <Textarea id={field} name={field} rows={3} maxLength={2000} defaultValue={given[0] ?? ''} {...wrong} />}
        </Field>
      )
    }
    return (
      <fieldset key={q.id} data-invalid={error ? '' : undefined} aria-describedby={wrong['aria-describedby']}>
        <legend className="mb-1.5 text-sm leading-snug font-medium">{q.label}{!q.required && <> <Optional /></>}</legend>
        <div className="grid">
          {q.options.map((o) => (
            <Choice key={o} type={q.type === 'single' ? 'radio' : 'checkbox'} name={field} value={o} defaultChecked={given.includes(o)} className="py-1.5 md:py-1">{o}</Choice>
          ))}
        </div>
        {error && <FieldError id={`${field}-note`} className="mt-1">{error}</FieldError>}
      </fieldset>
    )
  })
}
