import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft, ChevronRight, Webhook } from 'lucide-react'
import { Dots } from '@/components/booking/booking-list'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Empty } from '@/components/ui/empty'
import { UpgradeNotice } from '@/components/upgrade-notice'
import { PRO, TEAM } from '@/lib/billing/plans'
import { workspacePlan } from '@/lib/billing/server'
import { INTEGRATIONS_PATH, WEBHOOKS_HELP_PATH, WEBHOOKS_PATH } from '@/lib/settings-paths'
import { webhooksFor } from '@/lib/webhooks/server'
import { eventLabel } from '@/lib/webhooks/words'
import { connector } from './access'
import { WebhookStatus } from './status'
import { NewWebhook } from './webhook-form'

export const metadata: Metadata = { title: 'Webhooks' }

/** Telling a business's own software about its bookings (D-175). */
export default async function WebhooksPage() {
  const workspace = await connector()
  if (!workspace) notFound()
  const { business, membership } = workspace
  const [{ limits, personal }, hooks] = await Promise.all([workspacePlan(business.id), webhooksFor(business.id)])
  return (
    <div className="grid max-w-3xl grid-cols-1 gap-5">
      <Link href={INTEGRATIONS_PATH} className="text-muted-foreground hover:text-foreground -my-1 flex items-center gap-1.5 justify-self-start py-1 text-sm"><ArrowLeft className="size-4" aria-hidden="true" /> Integrations</Link>
      {!limits.webhooks && <UpgradeNotice title={`Webhooks are part of ${personal ? PRO.name : TEAM.name}`} owner={membership.role === 'owner'} personal={personal}>Your own software hears about each booking as it happens.</UpgradeNotice>}
      <Card>
        <CardHeader>
          <CardTitle>Webhooks</CardTitle>
          <CardDescription>We tell your own software when something is booked, moved or cancelled. <Link href={WEBHOOKS_HELP_PATH} className="text-primary hover:underline">What we send</Link></CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-5">
          {hooks.length === 0 ? limits.webhooks && (
            <Empty icon={Webhook} title="No webhooks yet" action={<NewWebhook />}>You need an address from the software you use. If you’re not sure what that is, ask whoever looks after it.</Empty>
          ) : (
            <>
              <ul className="divide-y rounded-lg border">
                {hooks.map((h) => (
                  <li key={h.id} className="has-[a:focus-visible]:ring-ring hover:bg-muted/60 relative flex items-center gap-3 px-4 py-3.5 transition-colors first:rounded-t-lg last:rounded-b-lg has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-inset">
                    <div className="grid min-w-0 flex-1 gap-0.5">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <Link href={`${WEBHOOKS_PATH}/${h.id}`} className="min-w-0 truncate text-sm font-medium outline-none after:absolute after:inset-0">{new URL(h.url).host}</Link>
                        <WebhookStatus hook={h} />
                      </div>
                      <Dots>{h.events.map(eventLabel)}</Dots>
                    </div>
                    <ChevronRight className="text-muted-foreground/70 size-4 shrink-0" aria-hidden="true" />
                  </li>
                ))}
              </ul>
              {limits.webhooks && <div><NewWebhook /></div>}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
