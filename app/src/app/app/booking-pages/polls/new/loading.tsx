import { PageHeader } from '@/components/ui/page-header'
import { FormLoading } from '../../form-loading'

export default function NewPollLoading() {
  return (
    <div className="grid max-w-3xl grid-cols-1 gap-6">
      <PageHeader title="New poll" back={{ href: '/app/booking-pages/polls', label: 'Polls' }}>Offer a few times, see who can make which, then book the best one.</PageHeader>
      <FormLoading what="Loading your calendar…" />
    </div>
  )
}
