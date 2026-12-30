import Link from 'next/link'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { UpgradeNotice } from '@/components/upgrade-notice'
import { PRO, TEAM } from '@/lib/billing/plans'
import { formatCents } from '@/lib/booking/money'
import { paymentAccount } from '@/lib/booking/server'
import { PAYMENTS_WHERE } from '@/lib/payments'
import { INTEGRATIONS_PATH } from '@/lib/settings-paths'

/** Nothing here can take money until the business has connected Stripe. */
export async function NeedsStripe({ businessId, children }: { businessId: string; children: React.ReactNode }) {
  if (await paymentAccount(businessId)) return null
  return <Alert variant="warning"><AlertDescription><p>{children} <Link href={`${INTEGRATIONS_PATH}#stripe-connect`} className="font-medium underline underline-offset-2">Connect Stripe</Link></p></AlertDescription></Alert>
}

export function PaymentsUpgrade({ title, owner, personal, children }: { title: string; owner: boolean; personal: boolean; children: React.ReactNode }) {
  return (
    <UpgradeNotice title={`${title} are part of ${personal ? PRO.name : TEAM.name}`} owner={owner} personal={personal}>
      {children} {PAYMENTS_WHERE} {personal ? `Pro is ${formatCents(PRO.cents)}, once.` : `Team is ${formatCents(TEAM.first.cents)} for the first person and ${formatCents(TEAM.extra.cents)} for each one after, once.`}
    </UpgradeNotice>
  )
}
