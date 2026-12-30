import { PageHeader } from '@/components/ui/page-header'
import { Loading, LoadingCard, LoadingFields } from '@/components/ui/loading'

export default function NewInvoiceLoading() {
  return (
    <div className="grid max-w-2xl grid-cols-1 gap-6">
      <PageHeader title="New invoice" back={{ href: '/app/payments/invoices', label: 'Invoices' }}>We’ll email it with a link to pay you online.</PageHeader>
      <Loading><LoadingCard><LoadingFields fields={4} /></LoadingCard></Loading>
    </div>
  )
}
