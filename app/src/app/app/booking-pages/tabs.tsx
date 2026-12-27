import { Segments } from '@/components/ui/segments'
import { CLIENT_LINKS } from '@/lib/billing/plans'

/** Event types, and links made for one client (D-137). With client links hidden there's only one, so no tabs (D-139). */
export const EventTypeTabs = ({ current }: { current: 'types' | 'links' }) => CLIENT_LINKS && (
  <Segments label="Event types and client links" items={[
    { label: 'Event types', href: '/app/booking-pages', current: current === 'types' },
    { label: 'Client links', href: '/app/booking-pages/client-links', current: current === 'links' },
  ]} />
)
