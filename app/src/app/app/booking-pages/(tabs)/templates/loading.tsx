import { Loading, LoadingRows } from '@/components/ui/loading'

export default function TemplatesLoading() {
  return <Loading what="Loading your templates…"><LoadingRows rows={3} /></Loading>
}
