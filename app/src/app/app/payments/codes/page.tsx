import type { Metadata } from 'next'
import { TicketPercent } from 'lucide-react'
import { Dots } from '@/components/booking/booking-list'
import { CopyButton } from '@/components/copy-button'
import { StatusBadge } from '@/components/ui/badge'
import { Empty } from '@/components/ui/empty'
import { PageHeader } from '@/components/ui/page-header'
import { workspacePlan } from '@/lib/billing/server'
import { codesFor } from '@/lib/booking/discount-codes'
import { offText } from '@/lib/booking/discounts'
import { lastDayText } from '@/lib/booking/sessions-left'
import { requireWorkspace } from '@/lib/workspace'
import { localDay } from '@/lib/zoned-time'
import { NeedsStripe, PaymentsUpgrade } from '../notices'
import { PaymentTabs } from '../tabs'
import { CodeMenu, NewCode } from './code-form'

export const metadata: Metadata = { title: 'Discount codes' }

const dollars = (cents: number) => (cents % 100 ? (cents / 100).toFixed(2) : String(cents / 100))

export default async function CodesPage() {
  const { business, membership } = await requireWorkspace()
  const [{ limits, personal }, codes] = await Promise.all([workspacePlan(business.id), codesFor(business.id)])
  const now = new Date()
  const today = localDay(now, business.timezone)
  const rows = codes.map((c) => {
    const over = c.endsAt !== null && c.endsAt <= now
    const full = c.maxUses !== null && c.used >= c.maxUses
    return { ...c, over, full, works: !c.endedAt && !over && !full }
  }).sort((a, b) => Number(b.works) - Number(a.works))

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title="Discount codes" actions={limits.selling && codes.length > 0 && <NewCode today={today} />}>Money off anything you charge for, with a code people type before they pay.</PageHeader>
      <PaymentTabs current="codes" />
      {!limits.selling && <PaymentsUpgrade title="Discount codes" owner={membership.role === 'owner'} personal={personal}>Take a percentage or an amount off, until a day you choose or for the first few people.</PaymentsUpgrade>}
      {limits.selling && <NeedsStripe businessId={business.id}>You need Stripe to charge for anything, so codes have nothing to work on yet.</NeedsStripe>}
      {codes.length === 0 ? limits.selling && (
        <Empty icon={TicketPercent} title="No discount codes yet" action={<NewCode today={today} />}>
          Thank a regular, or run an offer. You choose how much comes off, the last day, and how many times it can be used.
        </Empty>
      ) : (
        <ul className="bg-card divide-y rounded-xl border shadow-xs">
          {rows.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3.5 sm:px-5">
              <div className="grid min-w-0 flex-1 basis-52 gap-0.5">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <h2 className="min-w-0 text-sm font-semibold break-all">{c.code}</h2>
                  {c.endedAt ? <StatusBadge tone="neutral">Off</StatusBadge> : c.over ? <StatusBadge tone="neutral">Ended</StatusBadge> : c.full && <StatusBadge tone="neutral">Used up</StatusBadge>}
                </div>
                <Dots>{[offText(c), c.maxUses !== null ? `${c.used} of ${c.maxUses} used` : c.used === 0 ? 'Not used yet' : `Used ${c.used === 1 ? 'once' : `${c.used} times`}`, c.endsAt && `${c.over ? 'Ended' : 'Until'} ${lastDayText(c.endsAt, business.timezone)}`]}</Dots>
              </div>
              {c.works && <CopyButton text={c.code} describe={`Copy ${c.code}`} label="Copy code" />}
              <div className="-mr-2 flex max-w-44 flex-wrap justify-end text-right"><CodeMenu key={c.id} id={c.id} on={!c.endedAt} used={c.used > 0} today={today} values={{ code: c.code, kind: c.percentOff !== null ? 'percent' : 'amount', off: c.percentOff !== null ? String(c.percentOff) : dollars(c.amountOffCents!), lastDay: c.endsAt ? localDay(new Date(c.endsAt.getTime() - 1), business.timezone) : '', maxUses: c.maxUses === null ? '' : String(c.maxUses) }} /></div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
