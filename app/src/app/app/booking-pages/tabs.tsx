import { Segments } from '@/components/ui/segments'
import { CLIENT_LINKS } from '@/lib/billing/plans'

type Tab = 'types' | 'one-off' | 'polls' | 'links' | 'templates' | 'forms'

/**
 * Event types, one-off meetings (D-167), polls (D-170), links made for one client (D-137), and what a team's owner and administrators set up: templates (D-157) and
 * routing forms (D-165).
 */
export function EventTypeTabs({ current, team = false }: { current: Tab; team?: boolean }) {
  const items: { tab: Tab; label: string; href: string }[] = [
    { tab: 'types', label: 'Event types', href: '/app/booking-pages' },
    { tab: 'one-off', label: 'One-off', href: '/app/booking-pages/one-off' },
    { tab: 'polls', label: 'Polls', href: '/app/booking-pages/polls' },
    ...(CLIENT_LINKS ? [{ tab: 'links' as const, label: 'Client links', href: '/app/booking-pages/client-links' }] : []),
    ...(team ? [{ tab: 'templates' as const, label: 'Templates', href: '/app/booking-pages/templates' }, { tab: 'forms' as const, label: 'Routing forms', href: '/app/booking-pages/forms' }] : []),
  ]
  return <Segments label="Kinds of event type" items={items.map(({ tab, label, href }) => ({ label, href, current: tab === current }))} />
}
