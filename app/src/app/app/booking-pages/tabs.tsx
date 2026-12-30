import { Segments } from '@/components/ui/segments'
import { CLIENT_LINKS } from '@/lib/billing/plans'

type Tab = 'types' | 'links' | 'templates'

/** Event types, links made for one client (D-137), and templates for a team (D-157). With nothing beside event types, no tabs (D-139). */
export function EventTypeTabs({ current, templates = false }: { current: Tab; templates?: boolean }) {
  const items: { tab: Tab; label: string; href: string }[] = [
    { tab: 'types', label: 'Event types', href: '/app/booking-pages' },
    ...(CLIENT_LINKS ? [{ tab: 'links' as const, label: 'Client links', href: '/app/booking-pages/client-links' }] : []),
    ...(templates ? [{ tab: 'templates' as const, label: 'Templates', href: '/app/booking-pages/templates' }] : []),
  ]
  return items.length > 1 && <Segments label="Kinds of event type" items={items.map(({ tab, label, href }) => ({ label, href, current: tab === current }))} />
}
