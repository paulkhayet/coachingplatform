import 'server-only'
import { PRO, TEAM } from '@/lib/billing/plans'
import { workspacePlan } from '@/lib/billing/server'
import type { PageHost } from '@/lib/booking/hosting'
import { paymentAccount } from '@/lib/booking/server'
import { meetForHost } from '@/lib/google/server'
import { canAssignHosts } from '@/lib/roles'
import type { Workspace } from '@/lib/workspace'
import { localDay } from '@/lib/zoned-time'
import { zoomForHost } from '@/lib/zoom/server'
import type { PageRow } from '../defaults'
import type { HostChoice } from '../host-picker'
import { coachOptions, hostSettings, usualHours } from '../hosts'
import { senderLook } from '../look'

/** What the form needs to know about whoever is filling it in, for a new link and for an existing one. */
export async function formSetup({ user, business, membership }: Workspace) {
  const personal = business.kind === 'personal'
  // A personal account has one host: its owner.
  const manager = canAssignHosts(membership.role) && !personal
  const [look, meet, zoom, { plan }, account, hours, options, shared] = await Promise.all([
    senderLook({ business, user }),
    meetForHost(user), zoomForHost(user), workspacePlan(business.id), paymentAccount(business.id), usualHours(user.id, membership.id),
    manager ? coachOptions(business.id) : [], manager ? hostSettings(business.id) : new Map<string, PageHost[]>(),
  ])
  const can = (id: string | null) => options.some((o) => o.id === id)
  /** Who hosts to begin with: whoever hosts `page`, or else you if you take bookings, or the first person who does. */
  const hostChoice = (page?: PageRow): HostChoice | undefined => manager ? {
    options,
    mode: !page || page.host_membership_id ? 'one' : page.needs_everyone ? 'everyone' : 'shared',
    hostId: page && can(page.host_membership_id) ? page.host_membership_id! : can(membership.id) ? membership.id : (options[0]?.id ?? ''),
    people: page ? shared.get(page.id) ?? [] : [],
    guestPicks: false,
    businessName: business.name,
  } : undefined
  return {
    hostChoice,
    meetConnected: meet.connected,
    fields: {
      look, hostName: user.fullName, usualHours: hours, paymentsReady: Boolean(account), zoomAvailable: zoom.available, meetAvailable: meet.available, connectGoogle: !manager && !meet.connected, connectZoom: !manager && !zoom.connected,
      upgradeTo: plan !== 'free' ? undefined : personal ? PRO.name : TEAM.name, today: localDay(new Date(), business.timezone),
    },
  }
}
