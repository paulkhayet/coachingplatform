import { Bar, Loading, LoadingCard, LoadingFields } from '@/components/ui/loading'

/** The event type form: the main settings, then the folded ones. */
export function FormLoading({ what = 'Loading this event type…' }: { what?: string }) {
  return (
    <Loading what={what}>
      <LoadingCard><LoadingFields fields={4} /></LoadingCard>
      <div className="bg-card divide-y rounded-xl border shadow-xs">
        {['w-24', 'w-32', 'w-28', 'w-20'].map((w) => <div key={w} className="grid gap-x-4 gap-y-2 px-5 py-4 sm:grid-cols-[11rem_minmax(0,1fr)]"><Bar className={w} /><Bar className="w-48" /></div>)}
      </div>
    </Loading>
  )
}
