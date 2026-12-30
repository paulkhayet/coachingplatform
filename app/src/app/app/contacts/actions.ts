'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { upgradeMessage } from '@/lib/billing/plans'
import { workspacePlan } from '@/lib/billing/server'
import { contactBookings, latestDetails } from '@/lib/booking/contacts'
import { report } from '@/lib/report'
import { createClient } from '@/lib/supabase/server'
import { requireWorkspace } from '@/lib/workspace'

export interface NoteState { ok?: boolean; message?: string; note?: string; /** When it was last changed, as saved now. */ at?: string | null }

/** Saves what the team has written about someone (D-169). `seen` is when the note they started from was last changed. */
export async function saveNote(bookingId: string, _prev: NoteState, formData: FormData): Promise<NoteState> {
  const { user, business } = await requireWorkspace()
  const note = String(formData.get('note') ?? '').replace(/\r\n/g, '\n').trim()
  const seen = String(formData.get('seen') ?? '') || null
  if (note.length > 5000) return { note, at: seen, message: `Keep notes under 5,000 characters. This is ${note.length.toLocaleString('en-US')}.` }
  const { limits, personal } = await workspacePlan(business.id)
  if (!limits.contacts) return { note, at: seen, message: upgradeMessage('contacts', personal) }
  const theirs = z.uuid().safeParse(bookingId).success ? await contactBookings(business.id, bookingId) : []
  if (!theirs?.length) return { note, at: seen, message: 'We couldn’t find this person. Refresh the page and try again.' }

  const supabase = await createClient()
  const key = { business_id: business.id, guest_email: latestDetails(theirs).email }
  const { data: before, error: unread } = await supabase.from('contact_notes').select('updated_at').match(key).maybeSingle<{ updated_at: string }>()
  if (unread) {
    report('Reading a contact note failed', unread)
    return { note, at: seen, message: 'Couldn’t save this note. Please try again.' }
  }
  // Someone else on the team may have written something meanwhile, and this would wipe it out.
  if (before && before.updated_at !== seen) return { note, at: seen, message: 'Someone has changed this note since you opened it. Copy what you wrote, then refresh the page to see theirs.' }

  const at = new Date().toISOString()
  const table = supabase.from('contact_notes')
  const { data, error } = !note ? await table.delete().match(key).select('updated_at')
    : before ? await table.update({ note, updated_by: user.id, updated_at: at }).match({ ...key, updated_at: before.updated_at }).select('updated_at')
    : await table.insert({ ...key, note, updated_by: user.id, updated_at: at }).select('updated_at')
  if (error || (note && !data?.length)) {
    if (error && error.code !== '23505') report('Saving a contact note failed', error)
    return { note, at: seen, message: error && error.code !== '23505' ? 'Couldn’t save this note. Please try again.' : 'Someone has changed this note since you opened it. Copy what you wrote, then refresh the page to see theirs.' }
  }
  revalidatePath('/app/contacts', 'layout')
  return { ok: true, note, at: note ? (data as { updated_at: string }[])[0].updated_at : null }
}
