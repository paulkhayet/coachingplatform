import { Bar, Loading, LoadingRows } from '@/components/ui/loading'
import { PageHeader } from '@/components/ui/page-header'
import { EventTypeTabs } from '../tabs'

export default function OneOffsLoading() {
  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title="One-off meetings"><Bar className="my-0.5 w-80 animate-pulse" /></PageHeader>
      <EventTypeTabs current="one-off" />
      <Loading what="Loading your one-off meetings…"><LoadingRows rows={4} /></Loading>
    </div>
  )
}
