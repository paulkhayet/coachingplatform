'use server'

import { notFound, redirect } from 'next/navigation'
import { activeMemberCount, proPrice, readPlan, teamPrice } from '@/lib/billing/server'
import { startPurchase, type Order } from '@/lib/billing/license'
import { MIN_UPGRADE_SIZE, chosenSeats } from '@/lib/billing/plans'
import { report } from '@/lib/report'
import { canManageTeam } from '@/lib/roles'
import { PLAN_PATH, TEAM_UPGRADE_PATH } from '@/lib/settings-paths'
import { isStripeConfigured } from '@/lib/stripe/server'
import { businessNameSchema } from '@/lib/validation'
import { requireWorkspace } from '@/lib/workspace'

async function buy(businessId: string, kind: 'personal' | 'business', order: () => Promise<Order>) {
  const { business, user, membership } = await requireWorkspace()
  if (!canManageTeam(membership.role) || business.kind !== kind) notFound()
  if (business.id !== businessId) redirect(`${PLAN_PATH}?error=account`)
  if (!isStripeConfigured) redirect(`${PLAN_PATH}?error=unavailable`)
  let url: string
  try {
    url = await startPurchase(business, { email: user.email, name: user.fullName }, order) ?? `${PLAN_PATH}?error=have`
  } catch (error) {
    report('Could not start the checkout', error instanceof Error ? error.message : 'unknown error')
    url = `${PLAN_PATH}?error=checkout`
  }
  redirect(url)
}

/** Buys Pro for a personal account (D-083): one card payment on Stripe Checkout. */
export async function buyPro(businessId: string) {
  await buy(businessId, 'personal', async () => (await readPlan(businessId)).plan === 'free'
    ? { product: 'pro', seats: 1, items: [{ price: await proPrice(), quantity: 1 }] }
    : null)
}

/**
 * Buys a team's seats (D-086), the first ones or more of them. The form says how big the team should be, not
 * how many to add, so sending it twice can't buy the same seats twice.
 */
export async function buySeats(businessId: string, form: FormData) {
  if (chosenSeats(form.get('seats'), 1) === null) redirect(`${PLAN_PATH}?error=seats`)
  await buy(businessId, 'business', async () => {
    const [{ plan, seats }, people] = [await readPlan(businessId), await activeMemberCount(businessId)]
    const have = plan === 'team' ? seats : 0
    return seatsOrder(have, chosenSeats(form.get('seats'), people)!)
  })
}

/**
 * Upgrades a personal account to a team's (D-133), from Free or Pro. Pro counts as the first person, so only
 * the people they add are paid for. The account changes once the payment is in (`becomeTeam`).
 */
export async function upgradeToTeam(businessId: string, form: FormData) {
  const name = businessNameSchema.safeParse(form.get('name'))
  if (!name.success) redirect(`${TEAM_UPGRADE_PATH}?error=name`)
  const size = chosenSeats(form.get('seats'), MIN_UPGRADE_SIZE)
  if (size === null) redirect(`${TEAM_UPGRADE_PATH}?error=seats`)
  await buy(businessId, 'personal', async () => {
    const { plan, personal } = await readPlan(businessId)
    // Paid for in another tab a moment ago.
    if (!personal) return null
    const order = await seatsOrder(plan === 'pro' ? 1 : 0, size)
    return order && { ...order, teamName: name.data }
  })
}

/** Seats for a team that has `have` of them and wants `want`. Priced as `seatsCents` says. */
async function seatsOrder(have: number, want: number): Promise<Order> {
  const adding = want - have
  if (adding < 1) return null
  const first = have ? 0 : 1
  return {
    product: 'team', seats: adding,
    items: [
      ...(first ? [{ price: await teamPrice('first'), quantity: 1 }] : []),
      ...(adding > first ? [{ price: await teamPrice('extra'), quantity: adding - first }] : []),
    ],
  }
}
