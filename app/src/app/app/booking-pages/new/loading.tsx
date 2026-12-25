import { PageHeader } from '@/components/ui/page-header'
import { Bar } from '@/components/ui/loading'
import { FormLoading } from '../form-loading'

export default function NewEventTypeLoading() {
  return (
    <div className="grid max-w-2xl grid-cols-1 gap-6">
      <PageHeader title="New event type" back={{ href: '/app/booking-pages', label: 'Event types' }}><Bar className="my-0.5 w-72 animate-pulse" /></PageHeader>
      <FormLoading />
    </div>
  )
}
