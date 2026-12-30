import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { MemberRole } from '@/db/schema'
import { canAssignHosts } from '@/lib/roles'
import type { Group } from './data'

/** Everyone on the team and every event type, for choosing what's in a group, with the group each event type is in now. */
export async function groupChoices(businessId: string, groups: Group[], groupId?: string) {
  const supabase = await createClient()
  const [{ data: members }, { data: pages }] = await Promise.all([
    supabase.from('memberships').select('id, user_id, role').eq('business_id', businessId).eq('status', 'active').order('created_at').returns<{ id: string; user_id: string; role: MemberRole }[]>(),
    supabase.from('booking_pages').select('id, title, group_id, active').eq('business_id', businessId).eq('for_client_link', false).is('archived_at', null).order('title').returns<{ id: string; title: string; group_id: string | null; active: boolean }[]>(),
  ])
  const { data: profiles } = members?.length ? await supabase.from('profiles').select('id, full_name, email').in('id', members.map((m) => m.user_id)).returns<{ id: string; full_name: string | null; email: string | null }[]>() : { data: [] }
  const nameOf = new Map((profiles ?? []).map((p) => [p.id, p.full_name || p.email || 'Unnamed']))
  const elsewhere = (id: string | null) => (id && id !== groupId ? groups.find((g) => g.id === id)?.name : undefined)
  return {
    people: (members ?? []).map((m) => ({ id: m.id, name: nameOf.get(m.user_id) ?? 'Unnamed', runsAnyway: canAssignHosts(m.role) })),
    types: (pages ?? []).map((p) => ({ id: p.id, title: p.title, group: p.group_id, note: [elsewhere(p.group_id) && `In ${elsewhere(p.group_id)} now`, !p.active && 'Off'].filter(Boolean).join(', ') || undefined })),
  }
}
