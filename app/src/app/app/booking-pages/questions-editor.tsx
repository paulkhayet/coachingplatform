import { Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Choice } from '@/components/ui/choice'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { MAX_QUESTIONS, QUESTION_TYPES, newQuestionId } from '@/lib/booking/questions'
import type { BookingQuestion } from '@/db/schema'

/** `locked`: existing questions can be read and removed, but not changed or added to. */
export function QuestionsEditor({ questions, onChange, locked = false }: { questions: BookingQuestion[]; onChange: (q: BookingQuestion[]) => void; locked?: boolean }) {
  const update = (i: number, patch: Partial<BookingQuestion>) => onChange(questions.map((q, j) => (j === i ? { ...q, ...patch } : q)))
  return (
    <div className="grid grid-cols-1 gap-4">
      {questions.map((q, i) => {
        const choice = q.type === 'single' || q.type === 'multiple'
        return (
          <div key={q.id} role="group" aria-label={`Question ${i + 1}`} className="grid gap-2.5 border-t pt-4">
            {/* One line where it fits. On phones the kind of answer goes under the question. */}
            <div className="flex flex-wrap items-center gap-2">
              <Input aria-label={`Question ${i + 1}`} value={q.label} maxLength={200} disabled={locked} placeholder="What would you like to talk about?" className="min-w-0 flex-1 basis-[calc(100%-3rem)] sm:basis-0" onChange={(ev) => update(i, { label: ev.target.value })} />
              <Button type="button" variant="ghost" size="icon-sm" aria-label="Remove question" className="text-muted-foreground sm:order-last" onClick={() => onChange(questions.filter((_, j) => j !== i))}><Trash2 /></Button>
              <NativeSelect aria-label="Answer type" value={q.type} disabled={locked} className="w-44 sm:w-40" onChange={(ev) => update(i, { type: ev.target.value as BookingQuestion['type'], options: ev.target.value === 'single' || ev.target.value === 'multiple' ? (q.options.length ? q.options : ['', '']) : [] })}>
                {QUESTION_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </NativeSelect>
              <Choice checked={q.required} disabled={locked} className="px-1" onChange={(ev) => update(i, { required: ev.target.checked })}>Required</Choice>
            </div>
            {choice && (
              <div className="grid gap-2 border-l-2 pl-3 sm:ml-1 sm:max-w-md">
                {q.options.map((o, k) => (
                  <div key={k} className="flex items-center gap-2">
                    <Input aria-label={`Choice ${k + 1}`} value={o} maxLength={100} disabled={locked} placeholder={`Choice ${k + 1}`} onChange={(ev) => update(i, { options: q.options.map((x, m) => (m === k ? ev.target.value : x)) })} />
                    <Button type="button" variant="ghost" size="icon-sm" aria-label="Remove choice" className="text-muted-foreground" disabled={locked || q.options.length <= 2} onClick={() => update(i, { options: q.options.filter((_, m) => m !== k) })}><Trash2 /></Button>
                  </div>
                ))}
                {!locked && q.options.length < 20 && <Button type="button" variant="ghost" size="sm" className="justify-self-start" onClick={() => update(i, { options: [...q.options, ''] })}><Plus /> Add choice</Button>}
              </div>
            )}
          </div>
        )
      })}
      {!locked && questions.length < MAX_QUESTIONS && (
        <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={() => onChange([...questions, { id: newQuestionId(), label: '', type: 'short', options: [], required: false }])}>
          <Plus /> Add a question
        </Button>
      )}
    </div>
  )
}
