import { Loading, LoadingRows } from '@/components/ui/loading'

export default function EventTypesLoading() {
  return <Loading what="Loading your event types…"><LoadingRows icon rows={5} /></Loading>
}
