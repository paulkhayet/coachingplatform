import { Bar, Loading, LoadingCard } from '@/components/ui/loading'

// Anyone who tries the address can be sent this, so it doesn't say what the page is.
export default function CompanyLoading() {
  return (
    <div className="grid grid-cols-1 gap-6">
      <Loading>
        <div className="grid gap-3"><Bar className="h-7 w-64" /><Bar className="w-72" /></div>
        <Bar className="h-9 w-64 rounded-lg" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="bg-card grid gap-2.5 rounded-xl border p-4 shadow-xs sm:p-5"><Bar className="w-20" /><Bar className="h-7 w-16" /><Bar className="h-3.5 w-28" /></div>)}</div>
        <LoadingCard title="w-40"><Bar className="h-52 w-full" /></LoadingCard>
      </Loading>
    </div>
  )
}
