import { Bar, Loading, LoadingRows } from '@/components/ui/loading'
import { PageHeader } from '@/components/ui/page-header'
import { PaymentTabs } from '../tabs'

export default function CodesLoading() {
  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title="Discount codes"><Bar className="my-0.5 w-72 animate-pulse" /></PageHeader>
      <PaymentTabs current="codes" />
      <Loading what="Loading your discount codes…"><LoadingRows rows={3} /></Loading>
    </div>
  )
}
