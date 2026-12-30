import { Loading, LoadingRows } from '@/components/ui/loading'

export default function PaymentLinksLoading() {
  return <Loading what="Loading your payment links…"><LoadingRows rows={3} /></Loading>
}
