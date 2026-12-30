import { Loading, LoadingRows } from '@/components/ui/loading'

export default function InvoicesLoading() {
  return <Loading what="Loading your invoices…"><LoadingRows rows={3} /></Loading>
}
