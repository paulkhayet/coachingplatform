import { Bar } from '@/components/ui/loading'
import { PageHeader } from '@/components/ui/page-header'
import { FormLoading } from '../form-loading'

/** A new one, or one that’s there. */
export default function TemplateLoading() {
  return (
    <div className="grid max-w-2xl grid-cols-1 gap-6">
      <PageHeader title={<Bar className="h-7 w-48 animate-pulse" />} back={{ href: '/app/booking-pages/templates', label: 'Templates' }}><Bar className="my-0.5 w-64 animate-pulse" /></PageHeader>
      <FormLoading what="Loading this template…" />
    </div>
  )
}
