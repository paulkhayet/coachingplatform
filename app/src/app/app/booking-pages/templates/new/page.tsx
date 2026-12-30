import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { PageHeader } from '@/components/ui/page-header'
import { workspacePlan } from '@/lib/billing/server'
import { canAssignHosts } from '@/lib/roles'
import { requireWorkspace } from '@/lib/workspace'
import { NEW_PAGE } from '../../defaults'
import { TemplateEditor } from '../editor'

export const metadata: Metadata = { title: 'New template' }

export default async function NewTemplatePage() {
  const workspace = await requireWorkspace()
  const { business, membership } = workspace
  if (business.kind === 'personal' || !canAssignHosts(membership.role)) redirect('/app/booking-pages')
  if ((await workspacePlan(business.id)).plan !== 'team') redirect('/app/booking-pages/templates')
  return (
    <div className="grid max-w-2xl grid-cols-1 gap-6">
      <PageHeader title="New template" back={{ href: '/app/booking-pages/templates', label: 'Templates' }}>Everyone you give it to gets their own event type like this one.</PageHeader>
      <TemplateEditor workspace={workspace} id={null} defaults={{ ...NEW_PAGE, locationType: 'phone', locationDetail: 'I’ll call you.' }} chosen={[]} everyone={false} locked={['name', 'length']} bottom="They can be booked right away" />
    </div>
  )
}
