import { Bar, Loading, LoadingRows } from '@/components/ui/loading'
import { PageHeader } from '@/components/ui/page-header'

export default function ContactsLoading() {
  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title="Contacts"><Bar className="my-0.5 w-64 animate-pulse" /></PageHeader>
      <Loading what="Loading your contacts…"><Bar className="h-9 w-72 max-w-full rounded-md" /><LoadingRows rows={6} /></Loading>
    </div>
  )
}
