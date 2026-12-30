import { Loading, LoadingRows } from '@/components/ui/loading'

export default function RoutingFormsLoading() {
  return <Loading what="Loading your routing forms…"><LoadingRows rows={3} /></Loading>
}
