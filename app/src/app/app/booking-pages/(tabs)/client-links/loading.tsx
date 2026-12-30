import { Loading, LoadingRows } from '@/components/ui/loading'

export default function ClientLinksLoading() {
  return <Loading what="Loading your client links…"><LoadingRows rows={4} /></Loading>
}
