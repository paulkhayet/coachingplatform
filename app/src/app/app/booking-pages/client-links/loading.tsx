import { Bar, Loading, LoadingRows } from '@/components/ui/loading'
import { PageHeader } from '@/components/ui/page-header'
import { EventTypeTabs } from '../tabs'

export default function ClientLinksLoading() {
  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title="Client links"><Bar className="my-0.5 w-80 animate-pulse" /></PageHeader>
      <EventTypeTabs current="links" />
      <Loading what="Loading your client links…"><LoadingRows rows={4} /></Loading>
    </div>
  )
}
