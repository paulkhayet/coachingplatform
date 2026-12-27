import { PageHeader } from '@/components/ui/page-header'
import { FormLoading } from '../../form-loading'

export default function NewClientLinkLoading() {
  return (
    <div className="grid max-w-2xl grid-cols-1 gap-6">
      <PageHeader title="New client link" back={{ href: '/app/booking-pages/client-links', label: 'Client links' }}>A private link for one client. Set it up however you’ve agreed with them.</PageHeader>
      <FormLoading what="Loading…" />
    </div>
  )
}
