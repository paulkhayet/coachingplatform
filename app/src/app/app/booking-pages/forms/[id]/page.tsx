import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { Alert, AlertDescription } from '@/components/ui/alert'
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
      {made && <Alert variant="success"><AlertDescription>Your form is ready. Share its link, or add it to your website.</AlertDescription></Alert>}
      {broken.length > 0 && <Alert variant="warning"><AlertDescription><ul className="grid gap-1">{broken.map((b) => <li key={b}>{b}</li>)}</ul></AlertDescription></Alert>}
      <RoutingFormEditor action={putForm.bind(null, id)} targets={targets} businessSlug={business.slug}
        defaults={{ name: form.name, slug: form.slug, intro: form.intro ?? '', askContact: form.askContact, questions: parseQuestions(form.questions), rules: form.rules, fallback: form.fallback }} />
      <EmbedCode what="form" code={embedCode(siteUrl, business.slug, form.slug, form.name)} link={`${siteUrl.replace(/^https?:\/\//, '')}${path}`} />
      <DeleteForm id={id} />
    </div>
  )
}
