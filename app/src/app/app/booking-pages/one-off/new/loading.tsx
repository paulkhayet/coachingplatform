import { PageHeader } from '@/components/ui/page-header'
import { FormLoading } from '../../form-loading'

export default function NewOneOffLoading() {
  return (
    <div className="grid max-w-2xl grid-cols-1 gap-6">
      <PageHeader title="New one-off meeting" back={{ href: '/app/booking-pages/one-off', label: 'One-off meetings' }}>A link for a single meeting. Whoever books it first gets it, and then it stops working.</PageHeader>
      <FormLoading what="Loading…" />
    </div>
  )
}
