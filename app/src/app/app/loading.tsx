import { PageHeader } from '@/components/ui/page-header'
import { Bar, Loading, LoadingCard } from '@/components/ui/loading'

/** Today, and any page without a shape of its own. */
export default function TodayLoading() {
  return (
    <Loading>
      <PageHeader title={<Bar className="my-1 h-6 w-64" />}><Bar className="my-0.5 w-40" /></PageHeader>
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <LoadingCard>
          {['w-44', 'w-32', 'w-52', 'w-36'].map((w) => (
            <div key={w} className="grid gap-x-4 gap-y-2 sm:grid-cols-[9.25rem_minmax(0,1fr)]">
              <Bar className="w-28" />
              <div className="grid gap-2"><Bar className={w} /><Bar className="h-3.5 w-24" /></div>
            </div>
          ))}
        </LoadingCard>
        <LoadingCard title="w-20"><Bar className="w-48" /><Bar className="h-8 w-28 rounded-md" /></LoadingCard>
      </div>
    </Loading>
  )
}
