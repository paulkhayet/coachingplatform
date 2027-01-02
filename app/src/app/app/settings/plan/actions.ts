'use server'

import { notFound, redirect } from 'next/navigation'
import { paymentPage, proOrder, seatsOrder, teamOrder } from '@/lib/billing/checkout'
import type { Order } from '@/lib/billing/license'
import { MIN_UPGRADE_SIZE, chosenSeats } from '@/lib/billing/plans'
import { readPlan } from '@/lib/billing/server'
import { canManageTeam } from '@/lib/roles'
import { PLAN_PATH, TEAM_UPGRADE_PATH } from '@/lib/settings-paths'
import { businessNameSchema } from '@/lib/validation'
import { requireWorkspace } from '@/lib/workspace'

async function buy(businessId: string, kind: 'personal' | 'business', order: () => Promise<Order>) {
  const { business, user, membership } = await requireWorkspace()
  if (!canManageTeam(membership.role) || business.kind !== kind) notFound()
  if (business.id !== businessId) redirect(`${PLAN_PATH}?error=account`)
  redirect(await paymentPage(business, { email: user.email, name: user.fullName }, order))
}

/** Buys Pro for a personal account (D-083): one card payment on Stripe Checkout. */
export async function buyPro(businessId: string) {
  await buy(businessId, 'personal', proOrder(businessId))
}

/**
 * Buys a team's seats (D-086), the first ones or more of them. The form says how big the team should be, not
 * how many to add, so sending it twice can't buy the same seats twice.
 */
export async function buySeats(businessId: string, form: FormData) {
  if (chosenSeats(form.get('seats'), 1) === null) redirect(`${PLAN_PATH}?error=seats`)
  await buy(businessId, 'business', teamOrder(businessId, form.get('seats')))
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
