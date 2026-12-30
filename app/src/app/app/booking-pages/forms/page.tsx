import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ChevronRight, Plus, Split } from 'lucide-react'
import { Dots } from '@/components/booking/booking-list'
import { CopyButton } from '@/components/copy-button'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { StatusBadge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Empty } from '@/components/ui/empty'
import { PageHeader } from '@/components/ui/page-header'
import { UpgradeNotice } from '@/components/upgrade-notice'
import { upgradeMessage } from '@/lib/billing/plans'
import { workspacePlan } from '@/lib/billing/server'
import { bookingPath } from '@/lib/booking/links'
import { formsOf, routeTargets } from '@/lib/booking/routing-forms'
import { siteUrl } from '@/lib/env'
import { canAssignHosts } from '@/lib/roles'
import { requireWorkspace } from '@/lib/workspace'
import { EventTypeTabs } from '../tabs'
import { brokenRoutes } from './broken'

export const metadata: Metadata = { title: 'Routing forms' }

/** A few questions that send each guest to the right place (D-165). */
export default async function RoutingFormsPage({ searchParams }: { searchParams: Promise<{ gone?: string }> }) {
  const { business, membership } = await requireWorkspace()
  if (business.kind === 'personal' || !canAssignHosts(membership.role)) redirect('/app/booking-pages')
  const [{ gone }, plan, forms, targets] = await Promise.all([searchParams, workspacePlan(business.id), formsOf(business.id), routeTargets(business.id)])
  const team = plan.plan === 'team'
  const add = team && <Button asChild><Link href="/app/booking-pages/forms/new"><Plus /> New form</Link></Button>
  const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`
  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title="Event types" actions={forms.length > 0 && add}>Ask a few questions first, and send each guest to the right person.</PageHeader>
      <EventTypeTabs current="forms" team />
      {gone && <Alert variant="success"><AlertDescription>The form is gone, and its link no longer works.</AlertDescription></Alert>}
      {!team && <UpgradeNotice title="Routing forms come with Team" owner={membership.role === 'owner'}>{upgradeMessage('routing', false)}</UpgradeNotice>}
      {forms.length === 0 ? team && (
        <Empty icon={Split} title="No routing forms yet" action={add}>Guests answer a few questions, and your rules decide what they can book and with whom. Like sending big companies to your sales lead, and everyone else to whoever’s free.</Empty>
      ) : (
        <ul className="bg-card divide-y overflow-hidden rounded-xl border shadow-xs">
          {forms.map((f) => {
            const path = bookingPath(business.slug, f.slug)
            return (
              <li key={f.id} className="hover:bg-muted/60 has-[h2_a:focus-visible]:ring-ring relative flex items-center gap-4 px-4 py-3.5 text-sm transition-colors has-[h2_a:focus-visible]:ring-2 has-[h2_a:focus-visible]:ring-inset sm:px-5">
                <div className="grid min-w-0 flex-1 gap-0.5">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <h2 className="min-w-0 font-semibold break-words"><Link href={`/app/booking-pages/forms/${f.id}`} className="outline-none after:absolute after:inset-0">{f.name}</Link></h2>
                    {brokenRoutes(f, targets).length > 0 && <StatusBadge tone="warning">Needs a look</StatusBadge>}
                  </div>
                  <Dots>{[count(f.questions.length, 'question'), count(f.rules.length, 'rule'), path]}</Dots>
                </div>
                <div className="relative z-1"><CopyButton text={`${siteUrl}${path}`} describe={`Copy the link to ${f.name}`} /></div>
                <ChevronRight className="text-muted-foreground/70 size-4 shrink-0" aria-hidden="true" />
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
