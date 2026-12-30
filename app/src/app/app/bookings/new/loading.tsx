import { SlotsLoading } from '@/components/booking/time-grid'
import { Card, CardContent } from '@/components/ui/card'
import { PageHeader } from '@/components/ui/page-header'
import { Bar } from '@/components/ui/loading'

export default function BookForGuestLoading() {
  return (
    <div className="grid max-w-2xl grid-cols-1 gap-6">
      <PageHeader title="Book for a guest" help="book-for-a-guest" back={{ href: '/app/bookings', label: 'Bookings' }}>For someone who asked you directly, like on the phone. We’ll email them the confirmation, with a link to change or cancel it.</PageHeader>
      <Card>
        <CardContent className="grid grid-cols-1 gap-5">
          <div aria-hidden="true" className="grid animate-pulse gap-2"><Bar className="h-3.5 w-20" /><div className="flex flex-wrap gap-2"><Bar className="h-9 w-36 rounded-md" /><Bar className="h-9 w-28 rounded-md" /></div></div>
          <SlotsLoading />
        </CardContent>
      </Card>
    </div>
  )
}
