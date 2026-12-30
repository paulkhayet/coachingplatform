import { Loading, LoadingRows } from '@/components/ui/loading'

export default function PackagesLoading() {
  return <Loading what="Loading your packages…"><LoadingRows rows={3} /></Loading>
}
