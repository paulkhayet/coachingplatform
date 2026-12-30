import { Bar, Loading, LoadingRows } from '@/components/ui/loading'
import { PageHeader } from '@/components/ui/page-header'
import { PaymentTabs } from '../tabs'

export default function PackagesLoading() {
  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title="Packages"><Bar className="my-0.5 w-80 animate-pulse" /></PageHeader>
      <PaymentTabs current="packages" />
      <Loading what="Loading your packages…"><LoadingRows rows={3} /></Loading>
    </div>
  )
}
