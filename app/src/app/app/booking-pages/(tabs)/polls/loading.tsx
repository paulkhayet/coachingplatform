import { Loading, LoadingRows } from '@/components/ui/loading'

export default function PollsLoading() {
  return <Loading what="Loading your polls…"><LoadingRows rows={4} /></Loading>
}
