import Link from 'next/link'
import { Webhook } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PLAN_PATH, WEBHOOKS_HELP_PATH, WEBHOOKS_PATH } from '@/lib/settings-paths'
import { webhooksFor } from '@/lib/webhooks/server'
import { Connection } from './connection'

/** Telling a business's own software about its bookings (D-175). `upgradeTo` is the plan that has it, for an account that doesn't. */
export async function WebhooksCard({ businessId, upgradeTo }: { businessId: string; upgradeTo?: string }) {
  const hooks = await webhooksFor(businessId)
  const on = hooks.filter((h) => !h.offAt)
  const trouble = hooks.some((h) => (h.offAt ? h.offReason !== 'asked' : h.failingSince))
  return (
    <Connection id="webhooks" icon={Webhook} name="Webhooks" description="Tell your own software when something is booked, moved or cancelled."
      status={trouble ? { tone: 'warning', text: 'Needs a look' } : on.length ? { tone: 'success', text: `${on.length} on` } : null}>
      {upgradeTo && !hooks.length && <p className="text-sm">Webhooks are part of {upgradeTo}.</p>}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        {upgradeTo && !hooks.length ? <Button asChild variant="outline"><Link href={PLAN_PATH}>See {upgradeTo}</Link></Button> : <Button asChild variant="outline"><Link href={WEBHOOKS_PATH}>{hooks.length ? 'Manage webhooks' : 'Set up webhooks'}</Link></Button>}
        <Link href={WEBHOOKS_HELP_PATH} className="text-primary text-sm hover:underline">What we send</Link>
      </div>
    </Connection>
  )
}
