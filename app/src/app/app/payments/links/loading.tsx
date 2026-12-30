import { Bar, Loading, LoadingRows } from '@/components/ui/loading'
import { PageHeader } from '@/components/ui/page-header'
import { PaymentTabs } from '../tabs'

export default function PaymentLinksLoading() {
  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title="Payment links"><Bar className="my-0.5 w-72 animate-pulse" /></PageHeader>
      <PaymentTabs current="links" />
      <Loading what="Loading your payment links…"><LoadingRows rows={3} /></Loading>
    </div>
  )
}
