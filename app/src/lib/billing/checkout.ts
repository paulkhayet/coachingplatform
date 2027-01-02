import 'server-only'

import { report } from '@/lib/report'
import { PLAN_PATH } from '@/lib/settings-paths'
import { isStripeConfigured } from '@/lib/stripe/server'
import { startPurchase, type Order } from './license'
import { chosenSeats } from './plans'
import { activeMemberCount, proPrice, readPlan, teamPrice } from './server'

// What someone can buy, and the way to Stripe's page for it: from Settings → Plan, and from the home page (D-190).
// Callers check that whoever's asking owns the account.

/** Pro for a personal account (D-083). */
export const proOrder = (businessId: string) => async (): Promise<Order> => (await readPlan(businessId)).plan === 'free'
  ? { product: 'pro', seats: 1, items: [{ price: await proPrice(), quantity: 1 }] }
  : null

/** A team of `size` (D-086): the first seats, or more of them. Never fewer than the people already on it. */
export const teamOrder = (businessId: string, size: unknown) => async (): Promise<Order> => {
  const [{ plan, seats }, people] = await Promise.all([readPlan(businessId), activeMemberCount(businessId)])
  return seatsOrder(plan === 'team' ? seats : 0, chosenSeats(size, people)!)
}

/** Seats for a team that has `have` of them and wants `want`. Priced as `seatsCents` says. */
export async function seatsOrder(have: number, want: number): Promise<Order> {
  const adding = want - have
  if (adding < 1) return null
  const first = have ? 0 : 1
  const items = await Promise.all([
    ...(first ? [teamPrice('first').then((price) => ({ price, quantity: 1 }))] : []),
    ...(adding > first ? [teamPrice('extra').then((price) => ({ price, quantity: adding - first }))] : []),
  ])
  return { product: 'team', seats: adding, items }
}

/** Stripe's page for an order, or the Plan page with what went wrong. `newcomer` is someone who made their account to buy it. */
export async function paymentPage(business: { id: string; name: string }, buyer: { email: string; name: string }, order: () => Promise<Order>, newcomer = false): Promise<string> {
  if (!isStripeConfigured) return `${PLAN_PATH}?error=unavailable`
  try {
    return await startPurchase(business, buyer, order, newcomer) ?? `${PLAN_PATH}?error=have`
  } catch (error) {
    report('Could not start the checkout', error instanceof Error ? error.message : 'unknown error')
    return `${PLAN_PATH}?error=checkout`
  }
}
