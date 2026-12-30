import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { ExternalLink } from 'lucide-react'
import { CopyButton } from '@/components/copy-button'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { PageHeader } from '@/components/ui/page-header'
import { bookingPath, embedCode } from '@/lib/booking/links'
import { parseQuestions } from '@/lib/booking/questions'
import { formOf, routeTargets } from '@/lib/booking/routing-forms'
import { siteUrl } from '@/lib/env'
import { canAssignHosts } from '@/lib/roles'
import { requireWorkspace } from '@/lib/workspace'
import { EmbedCode } from '../../[id]/embed-code'
import { putForm } from '../actions'
import { brokenRoutes } from '../broken'
import { DeleteForm, RoutingFormEditor } from '../editor'
import { FormTabs } from './tabs'

export const metadata: Metadata = { title: 'Routing form' }

export default async function RoutingFormPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ made?: string }> }) {
  const { business, membership } = await requireWorkspace()
  const [{ id }, { made }] = await Promise.all([params, searchParams])
  if (business.kind === 'personal' || !canAssignHosts(membership.role)) redirect('/app/booking-pages')
  const [form, targets] = await Promise.all([/^[0-9a-f-]{36}$/.test(id) ? formOf(business.id, id) : null, routeTargets(business.id)])
  if (!form) notFound()
  const path = bookingPath(business.slug, form.slug)
  const broken = brokenRoutes(form, targets)
  return (
    <div className="grid max-w-2xl grid-cols-1 gap-6">
      <PageHeader title={form.name} back={{ href: '/app/booking-pages/forms', label: 'Routing forms' }}
        actions={<><CopyButton text={`${siteUrl}${path}`} label="Copy link" describe={`Copy the link to ${form.name}`} /><Button asChild variant="outline" size="sm"><a href={path} target="_blank" rel="noreferrer">Try it <ExternalLink /></a></Button></>} />
      <FormTabs id={id} current="setup" />
      {made && <Alert variant="success"><AlertDescription>Your form is ready. Share its link, or add it to your website.</AlertDescription></Alert>}
      {broken.length > 0 && <Alert variant="warning"><AlertDescription><ul className="grid gap-1">{broken.map((b) => <li key={b}>{b}</li>)}</ul></AlertDescription></Alert>}
      <RoutingFormEditor action={putForm.bind(null, id)} targets={targets} businessSlug={business.slug}
        defaults={{ name: form.name, slug: form.slug, intro: form.intro ?? '', askContact: form.askContact, questions: parseQuestions(form.questions), rules: form.rules, fallback: form.fallback }} />
      <EmbedCode what="form" code={embedCode(siteUrl, business.slug, form.slug, form.name)} link={`${siteUrl.replace(/^https?:\/\//, '')}${path}`} />
      <DeleteForm id={id} />
    </div>
  )
}
