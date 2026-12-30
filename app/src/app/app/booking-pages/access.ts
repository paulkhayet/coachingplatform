import 'server-only'
import { canAssignHosts } from '@/lib/roles'
import type { Workspace } from '@/lib/workspace'
import { groupsOf, type Group } from '../team/groups/data'
import { coachOptions, type CoachOption } from './hosts'

// Who can change an event type, for what the pages offer and say. The database decides again when anything is saved.

export type TypeRow = { id: string; host_membership_id: string | null; group_id: string | null }

export interface TypeAccess {
  /** Runs the business, and with it every event type. */
  manages: boolean
  groups: Group[]
  /** Whether they run this group (D-154). */
  leads: (groupId: string | null) => boolean
  canEdit: (page: TypeRow) => boolean
  /** Who they can choose as hosts, for a new event type or one they can change. Null when they can't choose: they host it themselves. */
  hosts: (page?: TypeRow & { hosts: string[] }) => Promise<CoachOption[] | null>
}

export async function typeAccess({ business, membership }: Pick<Workspace, 'business' | 'membership'>): Promise<TypeAccess> {
  const personal = business.kind === 'personal'
  const manages = canAssignHosts(membership.role)
  const groups = personal ? [] : await groupsOf(business.id)
  const led = new Set(groups.filter((g) => g.leads.includes(membership.id)).map((g) => g.id))
  const leads = (groupId: string | null) => groupId !== null && led.has(groupId)
  return {
    manages, groups, leads,
    canEdit: (page) => manages || page.host_membership_id === membership.id || leads(page.group_id),
    hosts: async (page) => {
      // A personal account has one host: its owner.
      if (personal || !(manages || (page ? leads(page.group_id) : led.size))) return null
      const everyone = await coachOptions(business.id)
      if (manages) return everyone
      // People in the group, and whoever hosts it already.
      const people = new Set([...groups.filter((g) => (page ? g.id === page.group_id : led.has(g.id))).flatMap((g) => g.people), ...(page?.hosts ?? []), ...(page?.host_membership_id ? [page.host_membership_id] : [])])
      return everyone.filter((p) => people.has(p.id))
    },
  }
}
