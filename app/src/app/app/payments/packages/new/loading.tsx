import { PageHeader } from '@/components/ui/page-header'
import { FormLoading } from '@/app/app/booking-pages/form-loading'

export default function NewPackageLoading() {
  return (
    <div className="grid max-w-2xl grid-cols-1 gap-6">
      <PageHeader title="New package" back={{ href: '/app/payments/packages', label: 'Packages' }}>Several sessions for one price. Say what people get, then how the sessions work.</PageHeader>
      <FormLoading what="Loading…" />
    </div>
  )
}
