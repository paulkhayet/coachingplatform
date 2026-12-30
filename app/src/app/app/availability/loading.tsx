import { PageHeader } from '@/components/ui/page-header'
import { Bar, Loading, LoadingCard } from '@/components/ui/loading'

export default function AvailabilityLoading() {
  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title="Availability" help="weekly-hours">When people can book you.</PageHeader>
      <Loading what="Loading your hours…">
        <LoadingCard>
          <div className="grid grid-cols-1 gap-4">
            {Array.from({ length: 7 }, (_, i) => (
              <div key={i} className="flex items-center gap-4"><Bar className="h-5 w-9 shrink-0 rounded-full" /><Bar className="w-20 shrink-0" /><Bar className="h-9 min-w-0 flex-1 rounded-md sm:max-w-56" /></div>
            ))}
          </div>
        </LoadingCard>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {['w-36', 'w-20'].map((w) => <LoadingCard key={w} title={w}><Bar className="w-64" /><Bar className="h-9 w-32 rounded-md" /></LoadingCard>)}
        </div>
      </Loading>
    </div>
  )
}
