import { PageHeader } from '@/components/ui/page-header'
import { FormLoading } from '../../../form-loading'

export default function EditPollLoading() {
  return (
    <div className="grid max-w-3xl grid-cols-1 gap-6">
      <PageHeader title="Edit poll" back={{ href: '/app/booking-pages/polls', label: 'Polls' }} />
      <FormLoading what="Loading your calendar…" />
    </div>
  )
}
