import { Loading, LoadingRows } from '@/components/ui/loading'

export default function CodesLoading() {
  return <Loading what="Loading your discount codes…"><LoadingRows rows={3} /></Loading>
}
