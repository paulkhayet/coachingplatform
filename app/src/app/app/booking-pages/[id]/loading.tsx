import { PageHeader } from '@/components/ui/page-header'
import { Bar } from '@/components/ui/loading'
import { FormLoading } from '../form-loading'

export default function EventTypeLoading() {
  return (
    <div className="grid max-w-2xl grid-cols-1 gap-6">
      <PageHeader title={<Bar className="my-1 h-6 w-56 animate-pulse" />} back={{ href: '/app/booking-pages', label: 'Event types' }} />
      <FormLoading />
    </div>
  )
}
