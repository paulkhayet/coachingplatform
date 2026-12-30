import 'server-only'
import { createClient } from '@/lib/supabase/server'

export interface Group {
  id: string
  name: string
  slug: string
  about: string | null
  /** The memberships of the people in it. */
  people: string[]
  /** Those of them who run it (D-154). */
  leads: string[]
}

/** A business's groups and who's in them (D-152). Row-level security keeps this to the people who work there. */
export async function groupsOf(businessId: string): Promise<Group[]> {
  const supabase = await createClient()
  const [{ data: groups }, { data: members }] = await Promise.all([
    supabase.from('team_groups').select('id, name, slug, about').eq('business_id', businessId).order('name').returns<Omit<Group, 'people' | 'leads'>[]>(),
    supabase.from('team_group_members').select('group_id, membership_id, lead').eq('business_id', businessId).returns<{ group_id: string; membership_id: string; lead: boolean }[]>(),
  ])
  return (groups ?? []).map((g) => {
    const its = (members ?? []).filter((m) => m.group_id === g.id)
    return { ...g, people: its.map((m) => m.membership_id), leads: its.filter((m) => m.lead).map((m) => m.membership_id) }
  })
}

/** Groups someone can put an event type in: any of them for whoever runs the business, and otherwise the ones they're in, or it's in already. */
export const groupsToChoose = (groups: Group[], me: { manages: boolean; membershipId: string }, current?: string | null) =>
  groups.filter((g) => me.manages || g.people.includes(me.membershipId) || g.id === current).map(({ id, name }) => ({ id, name }))
