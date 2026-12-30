'use client'

import { usePathname } from 'next/navigation'
import { Segments } from '@/components/ui/segments'

export function FormTabs({ id }: { id: string }) {
  const home = `/app/booking-pages/forms/${id}`
  const results = usePathname() === `${home}/results`
  return <Segments label="This form" items={[{ label: 'Set up', href: home, current: !results }, { label: 'Results', href: `${home}/results`, current: results }]} />
}
