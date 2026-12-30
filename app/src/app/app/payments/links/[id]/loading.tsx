import { Bar, Loading, LoadingRows } from '@/components/ui/loading'
import { PageHeader } from '@/components/ui/page-header'

export default function PaymentLinkLoading() {
  return (
    <div className="grid max-w-3xl grid-cols-1 gap-6">
      <PageHeader title={<Bar className="h-7 w-48 animate-pulse" />} back={{ href: '/app/payments/links', label: 'Payment links' }}><Bar className="my-0.5 w-40 animate-pulse" /></PageHeader>
      <Loading what="Loading this payment link…"><LoadingRows rows={3} /></Loading>
    </div>
  )
}
