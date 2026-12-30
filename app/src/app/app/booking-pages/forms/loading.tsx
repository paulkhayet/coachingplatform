import { Bar } from '@/components/ui/loading'
import { PageHeader } from '@/components/ui/page-header'
import { FormLoading } from '../form-loading'

/** A new one, or one that’s there. It’s up here so that going from Set up to Results doesn’t bring it back. */
export default function RoutingFormLoading() {
  return (
    <div className="grid max-w-2xl grid-cols-1 gap-6">
      <PageHeader title={<Bar className="h-7 w-48 animate-pulse" />} back={{ href: '/app/booking-pages/forms', label: 'Routing forms' }}><Bar className="my-0.5 w-64 animate-pulse" /></PageHeader>
      <FormLoading what="Loading this form…" />
    </div>
  )
}
