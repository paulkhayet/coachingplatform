'use server'

import { RedirectType, redirect } from 'next/navigation'
import { paymentPage, proOrder, teamOrder } from '@/lib/billing/checkout'
import { accountForPlan, accountToUpgrade, checkoutPath, wantedPlan } from '@/lib/billing/wanted-plan'
import { PLAN_PATH, TEAM_UPGRADE_PATH } from '@/lib/settings-paths'
import { getUser, openWorkspace, requireWorkspace } from '@/lib/workspace'
import { myAccounts } from './accounts'

/**
 * Opens Stripe's page for the plan someone chose on the home page (D-190), for the account it belongs to. It takes this
 * page's place in the browser's history, so Back goes to the home page rather than here, which would send them on again.
 */
export async function goToPay(form: FormData) {
  const wanted = wantedPlan({ plan: form.get('plan'), team: form.get('team') })
  if (!wanted) redirect('/#pricing', RedirectType.replace)
  const user = await getUser()
  if (!user) redirect(checkoutPath(wanted), RedirectType.replace)
  const { accounts, current } = await myAccounts(user.id)
  const account = accountToUpgrade(wanted, accounts, current)
  if (!account) redirect(accountForPlan(wanted), RedirectType.replace)
  await openWorkspace(account.businessId)
  // A business can't have Pro. It's Team that's on sale there.
  if (wanted.plan === 'pro' && account.kind === 'business') redirect(PLAN_PATH, RedirectType.replace)
  // Their own account becomes the team's, so it needs a name first (D-133).
  if (wanted.plan === 'team' && account.kind === 'personal') redirect(`${TEAM_UPGRADE_PATH}?team=${wanted.size}`, RedirectType.replace)
  const { business, user: buyer } = await requireWorkspace()
  const order = wanted.plan === 'pro' ? proOrder(business.id) : teamOrder(business.id, wanted.size)
  redirect(await paymentPage(business, { email: buyer.email, name: buyer.fullName }, order), RedirectType.replace)
}
