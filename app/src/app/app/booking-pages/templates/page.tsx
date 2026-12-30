import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ChevronRight, CopyPlus, Plus } from 'lucide-react'
import { Dots } from '@/components/booking/booking-list'
import { UpgradeNotice } from '@/components/upgrade-notice'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Empty } from '@/components/ui/empty'
import { PageHeader } from '@/components/ui/page-header'
import { upgradeMessage } from '@/lib/billing/plans'
import { workspacePlan } from '@/lib/billing/server'
import { lengthOptions, lengthText } from '@/lib/booking/lengths'
import { canAssignHosts } from '@/lib/roles'
import { requireWorkspace } from '@/lib/workspace'
import { groupsOf } from '../../team/groups/data'
import { coachOptions } from '../hosts'
import { EventTypeTabs } from '../tabs'
import { templatesOf, whoFor } from './data'

export const metadata: Metadata = { title: 'Templates' }

/** Event types set up once for several people (D-157). */
export default async function TemplatesPage({ searchParams }: { searchParams: Promise<{ gone?: string }> }) {
  const { business, membership } = await requireWorkspace()
  if (business.kind === 'personal' || !canAssignHosts(membership.role)) redirect('/app/booking-pages')
  const [{ gone }, plan, templates, groups, people] = await Promise.all([searchParams, workspacePlan(business.id), templatesOf(business.id), groupsOf(business.id), coachOptions(business.id)])
  const team = plan.plan === 'team'
  const add = team && <Button asChild><Link href="/app/booking-pages/templates/new"><Plus /> New template</Link></Button>
  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title="Event types" actions={templates.length > 0 && add}>Set an event type up once, and give it to as many people as you like.</PageHeader>
      <EventTypeTabs current="templates" templates />
      {gone && <Alert variant="success"><AlertDescription>The template is gone. The event types people got from it are their own now.</AlertDescription></Alert>}
      {!team && <UpgradeNotice title="Templates come with Team" owner={membership.role === 'owner'}>{upgradeMessage('templates', false)}</UpgradeNotice>}
      {templates.length === 0 ? team && (
        <Empty icon={CopyPlus} title="No templates yet" action={add}>Each person gets their own copy and link. You choose what stays the same for everyone, and what they can change.</Empty>
      ) : (
        <ul className="bg-card divide-y overflow-hidden rounded-xl border shadow-xs">
          {templates.map((t) => {
            const s = t.settings as { durationMinutes: number; priceCents: number | null; lengths: unknown }
            return (
              <li key={t.id}>
                <Link href={`/app/booking-pages/templates/${t.id}`} className="focus-ring-inset hover:bg-muted/60 flex items-center gap-4 px-4 py-3.5 text-sm transition-colors sm:px-5">
                  <span className="grid min-w-0 flex-1 gap-0.5"><span className="font-semibold break-words">{t.title}</span>
                    <Dots>{[lengthText(lengthOptions(s), 'min'), whoFor(t, groups, people), t.copies.length ? `${t.copies.length} ${t.copies.length === 1 ? 'copy' : 'copies'}` : null]}</Dots>
                  </span>
                  <ChevronRight className="text-muted-foreground/70 size-4 shrink-0" aria-hidden="true" />
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
