'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { adminDb } from '@/db/server'
import { teamGroups } from '@/db/schema'
import { workspacePlan } from '@/lib/billing/server'
import { upgradeMessage } from '@/lib/billing/plans'
import { PAGE_SLUG_PATTERN } from '@/lib/booking/schemas'
import { teamChanged } from '@/lib/booking/templates'
import { canAssignHosts } from '@/lib/roles'
import { createClient } from '@/lib/supabase/server'
import { fieldErrors, type FieldErrors } from '@/lib/validation'
import { requireWorkspace } from '@/lib/workspace'
import { groupsOf } from './data'

export interface GroupState {
  ok?: boolean
  message?: string
  errors?: FieldErrors
}

const schema = z.object({
  name: z.string().trim().min(2, 'Give the group a name').max(60, 'Keep the name under 60 characters'),
  slug: z.string().trim().toLowerCase().regex(PAGE_SLUG_PATTERN, 'Use lowercase letters, numbers and dashes, starting and ending with a letter or number'),
  about: z.string().trim().max(600, 'Keep this under 600 characters').transform((v) => v || null),
})

const NOT_ALLOWED = 'Only the owner or an administrator can do that.'
const FAILED = 'We couldn’t save this. Try again in a moment.'

const read = (formData: FormData) => schema.safeParse({ name: String(formData.get('name') ?? ''), slug: String(formData.get('slug') ?? ''), about: String(formData.get('about') ?? '') })
const ids = (formData: FormData, name: string) => z.array(z.uuid()).max(1000).catch([]).parse(formData.getAll(name))

function problem(error: { code?: string; message?: string; constraint_name?: string } | null): GroupState {
  if (error?.code !== '23505') return { message: FAILED }
  return `${error.message} ${error.constraint_name ?? ''}`.includes('name_key') ? { errors: { name: 'You already have a group with that name' } } : { errors: { slug: 'Another group, event type or form has that link. Try another.' } }
}

/**
 * Makes the group's people, who runs it, and its event types the ones that were ticked. The person's own access decides what
 * goes through. Group administrators only choose who's in it, and `leads` and `types` are null (D-154).
 */
async function fill(businessId: string, groupId: string, people: string[], leads: string[] | null, types: string[] | null): Promise<boolean> {
  const supabase = await createClient()
  const [{ data: inIt, error }, { data: has, error: failed }] = await Promise.all([
    supabase.from('team_group_members').select('membership_id, lead').eq('group_id', groupId).returns<{ membership_id: string; lead: boolean }[]>(),
    supabase.from('booking_pages').select('id').eq('group_id', groupId).returns<{ id: string }[]>(),
  ])
  if (error || failed) return false
  const was = { people: inIt.map((m) => m.membership_id), types: has.map((t) => t.id) }
  const runs = new Set(inIt.filter((m) => m.lead).map((m) => m.membership_id))
  // Someone who runs the group stays, unless an owner or administrator takes them out.
  const [join, leave] = [people.filter((id) => !was.people.includes(id)), was.people.filter((id) => !people.includes(id) && (leads || !runs.has(id)))]
  const [put, take] = types ? [types.filter((id) => !was.types.includes(id)), was.types.filter((id) => !types.includes(id))] : [[], []]
  const [start, stop] = leads ? [people.filter((id) => leads.includes(id) && !runs.has(id)), people.filter((id) => !leads.includes(id) && runs.has(id))] : [[], []]
  const steps = [
    leave.length ? supabase.from('team_group_members').delete().eq('group_id', groupId).in('membership_id', leave) : null,
    join.length ? supabase.from('team_group_members').insert(join.map((id) => ({ group_id: groupId, membership_id: id, business_id: businessId }))) : null,
    start.length ? supabase.from('team_group_members').update({ lead: true }).eq('group_id', groupId).in('membership_id', start) : null,
    stop.length ? supabase.from('team_group_members').update({ lead: false }).eq('group_id', groupId).in('membership_id', stop) : null,
    take.length ? supabase.from('booking_pages').update({ group_id: null }).eq('business_id', businessId).eq('group_id', groupId).in('id', take) : null,
    put.length ? supabase.from('booking_pages').update({ group_id: groupId }).eq('business_id', businessId).eq('for_client_link', false).in('id', put) : null,
  ]
  for (const step of steps) if (step && (await step).error) return false
  return true
}

export async function createGroup(_prev: GroupState, formData: FormData): Promise<GroupState> {
  const { business, membership } = await requireWorkspace()
  if (business.kind === 'personal' || !canAssignHosts(membership.role)) return { message: NOT_ALLOWED }
  if ((await workspacePlan(business.id)).plan !== 'team') return { message: upgradeMessage('groups', false) }
  const parsed = read(formData)
  if (!parsed.success) return { errors: fieldErrors(parsed.error) }
  let id: string
  try {
    ;[{ id }] = await adminDb().insert(teamGroups).values({ businessId: business.id, ...parsed.data }).returning({ id: teamGroups.id })
  } catch (error) {
    return problem((error as { cause?: { code?: string; message?: string } }).cause ?? (error as { code?: string }))
  }
  const filled = await fill(business.id, id, ids(formData, 'people'), ids(formData, 'leads'), ids(formData, 'types'))
  await teamChanged(business.id)
  revalidatePath('/app', 'layout')
  redirect(`/app/team/groups/${id}?${filled ? 'made' : 'partly'}=1`)
}

export async function saveGroup(id: string, _prev: GroupState, formData: FormData): Promise<GroupState> {
  const { business, membership } = await requireWorkspace()
  const manages = canAssignHosts(membership.role)
  if (!manages && !(await groupsOf(business.id)).find((g) => g.id === id)?.leads.includes(membership.id)) return { message: 'Only the group’s administrator, or the business’s owner or administrators, can change this.' }
  const parsed = read(formData)
  if (!parsed.success) return { errors: fieldErrors(parsed.error) }
  const supabase = await createClient()
  const { data, error } = await supabase.from('team_groups').update(parsed.data).eq('id', id).eq('business_id', business.id).select('id')
  if (error) return problem(error)
  if (!data.length) return { message: 'This group isn’t here any more.' }
  const filled = await fill(business.id, id, ids(formData, 'people'), manages ? ids(formData, 'leads') : null, manages ? ids(formData, 'types') : null)
  await teamChanged(business.id)
  if (!filled) return { message: 'Its name and link are saved, but not everyone in it. Try again.' }
  revalidatePath('/app', 'layout')
  return { ok: true, message: 'Saved' }
}

/** The people and event types stay. Only the group and its page go. */
export async function deleteGroup(id: string): Promise<GroupState> {
  const { business, membership } = await requireWorkspace()
  if (!canAssignHosts(membership.role) || !z.uuid().safeParse(id).success) return { message: NOT_ALLOWED }
  const supabase = await createClient()
  const { error } = await supabase.from('team_groups').delete().eq('id', id).eq('business_id', business.id)
  if (error) return { message: 'That didn’t work. Try again in a moment.' }
  await teamChanged(business.id)
  revalidatePath('/app', 'layout')
  redirect('/app/team')
}
