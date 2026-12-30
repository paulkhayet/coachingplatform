import { PageHeader } from '@/components/ui/page-header'
import { FormLoading } from '@/app/app/booking-pages/form-loading'

export default function EditPackageLoading() {
  return (
    <div className="grid max-w-2xl grid-cols-1 gap-6">
      <PageHeader title="Edit package" back={{ href: '/app/payments/packages', label: 'Packages' }} />
      <FormLoading what="Loading…" />
    </div>
  )
}
