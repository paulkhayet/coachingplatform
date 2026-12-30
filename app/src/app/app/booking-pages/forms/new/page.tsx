import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { PageHeader } from '@/components/ui/page-header'
import { workspacePlan } from '@/lib/billing/server'
import { newQuestionId } from '@/lib/booking/questions'
import { routeTargets } from '@/lib/booking/routing-forms'
import { canAssignHosts } from '@/lib/roles'
import { requireWorkspace } from '@/lib/workspace'
import { putForm } from '../actions'
import { RoutingFormEditor } from '../editor'

export const metadata: Metadata = { title: 'New routing form' }

export default async function NewRoutingFormPage() {
  const { business, membership } = await requireWorkspace()
  if (business.kind === 'personal' || !canAssignHosts(membership.role)) redirect('/app/booking-pages')
  const [plan, targets] = await Promise.all([workspacePlan(business.id), routeTargets(business.id)])
  if (plan.plan !== 'team') redirect('/app/booking-pages/forms')
  return (
    <div className="grid max-w-2xl grid-cols-1 gap-6">
      <PageHeader title="New routing form" back={{ href: '/app/booking-pages/forms', label: 'Routing forms' }}>Guests answer first. Then your rules decide where they go.</PageHeader>
      <RoutingFormEditor action={putForm.bind(null, null)} targets={targets} businessSlug={business.slug}
        defaults={{ name: '', slug: '', intro: '', askContact: true, questions: [{ id: newQuestionId(), label: '', type: 'single', options: ['', ''], required: true }], rules: [], fallback: null }} />
    </div>
  )
}
