import { PageHeader } from '@/components/ui/page-header'
import { Bar, Loading, LoadingRows } from '@/components/ui/loading'

export default function BookingsLoading() {
  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title="Bookings"><Bar className="my-0.5 w-80 animate-pulse" /></PageHeader>
      <Loading what="Loading your bookings…">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-2"><Bar className="h-9 w-24 rounded-md" /><Bar className="h-9 w-14 rounded-md" /><Bar className="h-9 w-24 rounded-md" /></div>
          <Bar className="h-9 w-56 rounded-md" />
        </div>
        {[2, 3].map((rows) => <div key={rows} className="grid grid-cols-1 gap-3"><Bar className="w-28" /><LoadingRows rows={rows} /></div>)}
      </Loading>
    </div>
  )
}
