import { PageHeader } from '@/components/ui/page-header'
import { Bar, Loading, LoadingRows } from '@/components/ui/loading'
import { EventTypeTabs } from './tabs'

export default function EventTypesLoading() {
  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title="Event types"><Bar className="my-0.5 w-80 animate-pulse" /></PageHeader>
      <EventTypeTabs current="types" />
      <Loading what="Loading your event types…"><LoadingRows icon rows={5} /></Loading>
    </div>
  )
}
