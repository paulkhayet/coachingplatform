import { Loading, LoadingRows } from '@/components/ui/loading'

export default function OneOffsLoading() {
  return <Loading what="Loading your one-off meetings…"><LoadingRows rows={4} /></Loading>
}
