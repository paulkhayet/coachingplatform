'use client'

import { useActionState } from 'react'
import { Hint } from '@/components/ui/field'
import { SaveRow } from '@/components/ui/save-row'
import { Textarea } from '@/components/ui/textarea'
import { saveNote, type NoteState } from '../actions'

/** What the team keeps about someone. The guest never sees it. */
export function Notes({ bookingId, note, at, who, changed }: { bookingId: string; note: string; at: string | null; /** Who else can read it. */ who: string; /** "Changed by Lou Park on Dec 29". */ changed?: string }) {
  const [state, action, pending] = useActionState<NoteState, FormData>(saveNote.bind(null, bookingId), {})
  return (
    <form action={action} className="grid grid-cols-1 gap-3">
      <input type="hidden" name="seen" value={(state.at === undefined ? at : state.at) ?? ''} />
      <Textarea id="note" name="note" rows={4} maxLength={5000} aria-label="Private notes" aria-describedby="note-hint" placeholder="What you talked about, what to bring up next time…" defaultValue={state.note ?? note} key={state.ok ? state.at : 'note'} />
      <Hint id="note-hint">{who}{changed && !state.ok ? ` ${changed}.` : ''}</Hint>
      <SaveRow state={state} pending={pending} label="Save notes" variant="outline" />
    </form>
  )
}
