import { SlotsLoading } from '@/components/booking/time-grid'
import { Card, CardContent } from '@/components/ui/card'
import { PageHeader } from '@/components/ui/page-header'

export default function EmailTimesLoading() {
  return (
    <div className="grid max-w-3xl grid-cols-1 gap-6">
      <PageHeader title="Times for an email" back={{ href: '/app/booking-pages', label: 'Event types' }}>Pick a few open times and paste them into an email. Each one is a link that books it.</PageHeader>
      <Card><CardContent><SlotsLoading /></CardContent></Card>
    </div>
  )
}
