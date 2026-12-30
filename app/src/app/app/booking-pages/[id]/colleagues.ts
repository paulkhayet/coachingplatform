import 'server-only'
import type { MemberRole } from '@/db/schema'
import { canAssignHosts } from '@/lib/roles'
import { createClient } from '@/lib/supabase/server'
import type { Group } from '../../team/groups/data'
import type { TypeRow } from '../access'

const names = new Intl.ListFormat('en-US', { type: 'conjunction' })

/** "Its host, owners and administrators" */
export const whoChanges = (page: Pick<TypeRow, 'host_membership_id'>, group?: string) => names.format([...(page.host_membership_id ? ['Its host'] : []), ...(group ? [`${group}’s group administrators`] : []), page.host_membership_id || group ? 'owners' : 'Owners', 'administrators'])

/** Who on the team could be let into this event type, and who has been (D-156). Leaves out people who can change it anyway. */
export async function accessFor(page: TypeRow, businessId: string, groups: Group[]) {
  const supabase = await createClient()
  const group = groups.find((g) => g.id === page.group_id)
  const [{ data: members }, { data: rows }] = await Promise.all([
    supabase.from('memberships').select('id, user_id, role').eq('business_id', businessId).eq('status', 'active').order('created_at').returns<{ id: string; user_id: string; role: MemberRole }[]>(),
    supabase.from('booking_page_access').select('membership_id, can_edit').eq('booking_page_id', page.id).order('created_at').returns<{ membership_id: string; can_edit: boolean }[]>(),
  ])
  const given = new Set((rows ?? []).map((r) => r.membership_id))
  // Anyone who already has a row is listed, so saving doesn't quietly drop it.
  const could = (members ?? []).filter((m) => given.has(m.id) || (!canAssignHosts(m.role) && m.id !== page.host_membership_id && !group?.leads.includes(m.id)))
  const { data: profiles } = could.length ? await supabase.from('profiles').select('id, full_name, email').in('id', could.map((m) => m.user_id)).returns<{ id: string; full_name: string | null; email: string | null }[]>() : { data: [] }
  const byId = new Map((profiles ?? []).map((p) => [p.id, p.full_name ?? p.email ?? 'Unnamed']))
  const people = could.map((m) => ({ id: m.id, name: byId.get(m.user_id) ?? 'Unnamed' }))
  return { people, access: (rows ?? []).filter((r) => people.some((p) => p.id === r.membership_id)).map((r) => ({ id: r.membership_id, canEdit: r.can_edit })), always: whoChanges(page, group?.name) }
}
