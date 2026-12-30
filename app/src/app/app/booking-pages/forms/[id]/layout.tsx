import { notFound, redirect } from 'next/navigation'
import { ExternalLink } from 'lucide-react'
import { CopyButton } from '@/components/copy-button'
import { Button } from '@/components/ui/button'
import { PageHeader } from '@/components/ui/page-header'
import { bookingPath } from '@/lib/booking/links'
import { formOf } from '@/lib/booking/routing-forms'
import { siteUrl } from '@/lib/env'
import { canAssignHosts } from '@/lib/roles'
import { requireWorkspace } from '@/lib/workspace'
import { FormTabs } from './tabs'

/** A routing form's name and tabs, which stay put between its two pages (D-181). */
export default async function RoutingFormLayout({ params, children }: { params: Promise<{ id: string }>; children: React.ReactNode }) {
  const [{ business, membership }, { id }] = await Promise.all([requireWorkspace(), params])
  if (business.kind === 'personal' || !canAssignHosts(membership.role)) redirect('/app/booking-pages')
  const form = /^[0-9a-f-]{36}$/.test(id) ? await formOf(business.id, id) : null
  if (!form) notFound()
  const path = bookingPath(business.slug, form.slug)
  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title={form.name} back={{ href: '/app/booking-pages/forms', label: 'Routing forms' }}
        actions={<><CopyButton text={`${siteUrl}${path}`} label="Copy link" describe={`Copy the link to ${form.name}`} /><Button asChild variant="outline" size="sm"><a href={path} target="_blank" rel="noreferrer">Try it <ExternalLink /></a></Button></>} />
      <FormTabs id={id} />
      {children}
    </div>
  )
}
