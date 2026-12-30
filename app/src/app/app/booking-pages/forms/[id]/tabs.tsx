import { Segments } from '@/components/ui/segments'

export function FormTabs({ id, current }: { id: string; current: 'setup' | 'results' }) {
  const home = `/app/booking-pages/forms/${id}`
  return <Segments label="This form" items={[{ label: 'Set up', href: home, current: current === 'setup' }, { label: 'Results', href: `${home}/results`, current: current === 'results' }]} />
}
