import { Card, CardContent } from '@/components/ui/card'
import { Bar } from '@/components/ui/loading'
import { PageHeader } from '@/components/ui/page-header'

export default function NewClientLinkLoading() {
  return (
    <div className="grid max-w-2xl grid-cols-1 gap-6">
      <PageHeader title="New client link" back={{ href: '/app/booking-pages/client-links', label: 'Client links' }}>They can book any time you’re free in the next 60 days, until they’ve used every session.</PageHeader>
      <Card>
        <CardContent aria-hidden="true" className="grid animate-pulse gap-5">
          {[1, 2, 3].map((n) => <div key={n} className="grid gap-2"><Bar className="h-3.5 w-28" /><Bar className="h-9 w-full rounded-md" /></div>)}
        </CardContent>
      </Card>
    </div>
  )
}
