import { Bar, Loading, LoadingRows } from '@/components/ui/loading'
import { PageHeader } from '@/components/ui/page-header'

export default function ContactLoading() {
  return (
    <div className="grid max-w-2xl grid-cols-1 gap-6">
      <PageHeader title={<Bar className="h-7 w-48 animate-pulse" />} back={{ href: '/app/contacts', label: 'Contacts' }}><Bar className="my-0.5 w-56 animate-pulse" /></PageHeader>
      <Loading what="Loading this person…"><LoadingRows rows={2} /><LoadingRows rows={4} /></Loading>
    </div>
  )
}
