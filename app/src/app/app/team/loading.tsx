import { PageHeader } from '@/components/ui/page-header'
import { Bar, Loading, LoadingCard, LoadingFields } from '@/components/ui/loading'

export default function TeamLoading() {
  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title="Team"><Bar className="my-0.5 w-80 animate-pulse" /></PageHeader>
      <Loading what="Loading your team…">
        <div className="grid grid-cols-1 gap-3">
          <Bar className="w-24" />
          <div className="bg-card divide-y rounded-xl border shadow-xs">
            {['w-28', 'w-24', 'w-32'].map((w) => (
              <div key={w} className="flex items-center gap-3 px-5 py-3.5"><Bar className="size-9 shrink-0 rounded-full" /><div className="grid flex-1 gap-2"><Bar className={w} /><Bar className="h-3.5 w-48" /></div></div>
            ))}
          </div>
        </div>
        <LoadingCard><LoadingFields fields={2} /></LoadingCard>
      </Loading>
    </div>
  )
}
