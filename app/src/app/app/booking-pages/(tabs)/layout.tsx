import Link from 'next/link'
import { Plus } from 'lucide-react'
import { Tabbed, type SectionTab } from '@/components/tabbed'
import { Button } from '@/components/ui/button'
import { CLIENT_LINKS } from '@/lib/billing/plans'
import { workspacePlan } from '@/lib/billing/server'
import { canAssignHosts } from '@/lib/roles'
import { requireWorkspace } from '@/lib/workspace'

const PATH = '/app/booking-pages'
const add = (label: string, href: string) => <Button asChild><Link href={`${PATH}${href}`}><Plus aria-hidden="true" /> {label}</Link></Button>

/**
 * Event types, one-off meetings (D-167), polls (D-170), links made for one client (D-137), and what a team's owner and
 * administrators set up: templates (D-157) and routing forms (D-165).
 */
export default async function EventTypesLayout({ children }: { children: React.ReactNode }) {
  const { business, membership } = await requireWorkspace()
  const { plan, limits } = await workspacePlan(business.id)
  const manages = business.kind === 'business' && canAssignHosts(membership.role)
  const team = manages && plan === 'team'
  const tabs: SectionTab[] = [
    { label: 'Event types', href: PATH, help: 'make-an-event-type', about: `What people can book with you${manages ? ' or your team' : ''}. Each one has its own link.`, action: add('New event type', '/new') },
    { label: 'One-off', href: `${PATH}/one-off`, help: 'one-off-meetings', about: 'A link for a single meeting. It stops working once someone books it.', action: limits.oneOffs && add('New one-off', '/one-off/new') },
    { label: 'Polls', href: `${PATH}/polls`, help: 'polls', about: 'Find a time that suits several people, then book it.', action: limits.polls && add('New poll', '/polls/new') },
    ...(CLIENT_LINKS ? [{ label: 'Client links', href: `${PATH}/client-links`, help: 'client-links', about: 'A private link for one client, with its own settings and number of sessions.', action: limits.clientLinks && add('New client link', '/client-links/new') }] : []),
    // After a downgrade, these still open from their old addresses.
    { label: 'Templates', href: `${PATH}/templates`, help: 'templates', about: 'Set an event type up once, and give it to as many people as you like.', action: team && add('New template', '/templates/new'), quiet: !team },
    { label: 'Routing forms', href: `${PATH}/forms`, help: 'routing-forms', about: 'Ask a few questions first, and send each guest to the right person.', action: team && add('New form', '/forms/new'), quiet: !team },
  ]
  return <Tabbed title="Event types" label="Kinds of event type" tabs={tabs}>{children}</Tabbed>
}
