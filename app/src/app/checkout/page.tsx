import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { CreditCard } from 'lucide-react'
import { StatusHeader } from '@/components/booking/guest-frame'
import { SiteCard, SitePage } from '@/components/site-frame'
import { accountForPlan, accountToUpgrade, checkoutPath, wantedPlan } from '@/lib/billing/wanted-plan'
import { getUser } from '@/lib/workspace'
import { myAccounts } from './accounts'
import { goToPay } from './actions'
import { GoOn } from './go-on'

export const metadata: Metadata = { title: 'Checkout', robots: { index: false } }

/**
 * Buying from the home page (D-190). Someone new makes an account first, because a plan has to belong to one. Everyone
 * else goes on to Stripe by themselves, or with the button if their browser doesn't.
 */
export default async function CheckoutPage({ searchParams }: { searchParams: Promise<{ plan?: string | string[]; team?: string | string[] }> }) {
  const wanted = wantedPlan(await searchParams)
  if (!wanted) redirect('/#pricing')
  const user = await getUser()
  if (!user) redirect(`/sign-up?next=${encodeURIComponent(checkoutPath(wanted))}`)
  const { accounts, current } = await myAccounts(user.id)
  if (!accountToUpgrade(wanted, accounts, current)) redirect(accountForPlan(wanted))
  return (
    <SitePage>
      <SiteCard className="text-sm">
        <StatusHeader icon={CreditCard} title="One moment">We’re taking you to the next step. You pay by card on Stripe’s page.</StatusHeader>
        <GoOn go={goToPay}>
          {wanted.plan === 'pro' ? <input type="hidden" name="plan" value="pro" /> : <input type="hidden" name="team" value={wanted.size} />}
        </GoOn>
      </SiteCard>
    </SitePage>
  )
}
