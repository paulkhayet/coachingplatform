import { Loading, LoadingRows } from '@/components/ui/loading'
import { PageHeader } from '@/components/ui/page-header'
import { PaymentTabs } from '../tabs'

export default function InvoicesLoading() {
  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title="Invoices">Send someone a bill, and see when it’s paid.</PageHeader>
      <PaymentTabs current="invoices" />
      <Loading what="Loading your invoices…"><LoadingRows rows={3} /></Loading>
    </div>
  )
}
