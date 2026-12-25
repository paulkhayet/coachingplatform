import { Card, CardContent } from '@/components/ui/card'
import { PageHeader } from '@/components/ui/page-header'
import { Bar, Loading } from '@/components/ui/loading'

export default function BookingLoading() {
  return (
    <div className="grid max-w-2xl grid-cols-1 gap-6">
      <PageHeader title={<Bar className="my-1 h-6 w-72 animate-pulse" />} back={{ href: '/app/bookings', label: 'Bookings' }} />
      <Loading what="Loading this booking…">
        <Card>
          <CardContent className="grid grid-cols-1 gap-5">
            <div className="flex items-center gap-3.5">
              <Bar className="size-11 shrink-0 rounded-lg" />
              <div className="grid flex-1 gap-2"><Bar className="w-48" /><Bar className="h-3.5 w-36" /></div>
            </div>
            <div className="grid gap-x-6 gap-y-5 border-t pt-5 sm:grid-cols-2">
              {['w-40', 'w-32', 'w-36', 'w-28'].map((w) => <div key={w} className="grid gap-2"><Bar className="h-3 w-16" /><Bar className={w} /></div>)}
            </div>
          </CardContent>
        </Card>
      </Loading>
    </div>
  )
}
