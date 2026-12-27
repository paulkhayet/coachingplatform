import { Segments } from '@/components/ui/segments'

/** Event types, and the links to them made for one client (D-137). */
export const EventTypeTabs = ({ current }: { current: 'types' | 'links' }) => (
  <Segments label="Event types and client links" items={[
    { label: 'Event types', href: '/app/booking-pages', current: current === 'types' },
    { label: 'Client links', href: '/app/booking-pages/client-links', current: current === 'links' },
  ]} />
)
