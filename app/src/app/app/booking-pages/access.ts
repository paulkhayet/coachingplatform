import 'server-only'
import { canAssignHosts } from '@/lib/roles'
import { createClient } from '@/lib/supabase/server'
import type { Workspace } from '@/lib/workspace'
import { groupsOf, type Group } from '../team/groups/data'
import { coachOptions, type CoachOption } from './hosts'

// Who can change an event type, for what the pages offer and say. The database decides again when anything is saved.

export type TypeRow = { id: string; host_membership_id: string | null; group_id: string | null; /** It's someone's copy of a template, so it stays theirs (D-157). */ template_id: string | null }

/** Who can be chosen as hosts. `alone` lists who can be the only one, when that isn't all of them. */
export interface HostOptions { options: CoachOption[]; alone?: string[] }

export interface TypeAccess {
  /** Runs the business, and with it every event type. */
  manages: boolean
  groups: Group[]
  /** Whether they run this group (D-154). */
  leads: (groupId: string | null) => boolean
  canEdit: (page: TypeRow) => boolean
  /** Whether they can see everyone's bookings for it in Analytics, and not just their own (D-156). */
  sees: (page: TypeRow) => boolean
  /** Whether they can let colleagues see or change it (D-156). */
  gives: (page: TypeRow) => boolean
  /** Who they can choose, for a new event type or one they can change. Null when they can't choose: they host it themselves. */
  hosts: (page?: TypeRow & { hosts: string[] }) => Promise<HostOptions | null>
}

export async function typeAccess({ business, membership }: Pick<Workspace, 'business' | 'membership'>): Promise<TypeAccess> {
  const personal = business.kind === 'personal'
  const manages = canAssignHosts(membership.role)
  const supabase = await createClient()
  // Neither matters to someone who can change everything.
  const [groups, { data: mine }, { data: setting }] = await Promise.all([
    personal ? [] : groupsOf(business.id),
    manages ? { data: [] } : supabase.from('booking_page_access').select('booking_page_id, can_edit').eq('membership_id', membership.id).returns<{ booking_page_id: string; can_edit: boolean }[]>(),
    manages ? { data: null } : supabase.from('businesses').select('members_share').eq('id', business.id).maybeSingle<{ members_share: boolean }>(),
  ])
  const shares = !personal && Boolean(setting?.members_share)
  const visible = new Set((mine ?? []).map((a) => a.booking_page_id))
  const editable = new Set((mine ?? []).filter((a) => a.can_edit).map((a) => a.booking_page_id))
  const led = groups.filter((g) => g.leads.includes(membership.id))
  const leads = (groupId: string | null) => led.some((g) => g.id === groupId)
  return {
    manages, groups, leads,
    canEdit: (page) => manages || page.host_membership_id === membership.id || leads(page.group_id) || editable.has(page.id),
    sees: (page) => manages || leads(page.group_id) || visible.has(page.id),
    gives: (page) => !personal && (manages || editable.has(page.id) || (shares && page.host_membership_id === membership.id)),
    hosts: async (page) => {
      // A personal account has one host: its owner.
      if (personal || page?.template_id) return null
      const runs = page ? led.filter((g) => g.id === page.group_id) : led
      const theirs = page ? page.host_membership_id === membership.id : true
      if (!manages && !(page && editable.has(page.id)) && !runs.length && !(shares && theirs)) return null
      const everyone = await coachOptions(business.id)
      if (manages || (page && editable.has(page.id))) return { options: everyone }
      // On their own: people in the group, themselves, and whoever hosts it already.
      const alone = new Set([membership.id, ...runs.flatMap((g) => g.people), ...(page?.hosts ?? []), ...(page?.host_membership_id ? [page.host_membership_id] : [])])
      const known = everyone.filter((p) => alone.has(p.id))
      // Together with them: anyone on the team, if members can do that (D-155).
      return shares && theirs ? { options: everyone, alone: known.map((p) => p.id) } : { options: known }
    },
  }
}
