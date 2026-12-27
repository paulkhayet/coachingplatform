import type { Workspace } from '@/lib/workspace'
import { canAssignHosts } from '@/lib/roles'

type Member = Pick<Workspace['membership'], 'id' | 'role'>

/** Owners and administrators run every client link, and everyone else the ones they host (D-138), as with event types. */
export const canRunLink = (me: Member, link: { page: { hostMembershipId: string | null } }) => canAssignHosts(me.role) || link.page.hostMembershipId === me.id

/** Whose links someone sees: only their own, or everyone's if undefined. */
export const linksHostedBy = (me: Member) => (canAssignHosts(me.role) ? undefined : me.id)
