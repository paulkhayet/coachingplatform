import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { and, count, desc, eq } from 'drizzle-orm'
import { SubmitButton } from '@/components/submit-button'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { StatusBadge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { bookingPages, licenses } from '@/db/schema'
import { adminDb } from '@/db/server'
import { FREE_VS_PRO, PAID_PLANS, PRO } from '@/lib/billing/plans'
import { workspacePlan } from '@/lib/billing/server'
import { formatCents } from '@/lib/booking/policy'
import { SUBSCRIPTION_PATH } from '@/lib/settings-paths'
import { isStripeConfigured, stripeLivemode } from '@/lib/stripe/server'
import { requireWorkspace } from '@/lib/workspace'
import { buyPro } from './actions'

export const metadata: Metadata = { title: 'Plan' }

const errors: Record<string, string> = {
  account: 'You switched accounts. Open Plan again from your personal account.',
  checkout: 'We couldn’t open the payment page, and nothing was charged. Try again in a moment.',
  unavailable: 'Pro isn’t on sale yet.',
}

/** Free or Pro, for a personal account (D-083). A business has Settings → Subscription. */
export default async function PlanPage({ searchParams }: { searchParams: Promise<{ error?: string; bought?: string }> }) {
  const [{ business }, params] = await Promise.all([requireWorkspace(), searchParams])
  if (business.kind !== 'personal') redirect(SUBSCRIPTION_PATH)
  const [plan, [pages], [last]] = await Promise.all([
    workspacePlan(business.id),
    adminDb().select({ n: count() }).from(bookingPages).where(and(eq(bookingPages.businessId, business.id), eq(bookingPages.active, true))),
    adminDb().select({ refundedAt: licenses.refundedAt }).from(licenses)
      .where(and(eq(licenses.businessId, business.id), eq(licenses.livemode, stripeLivemode))).orderBy(desc(licenses.createdAt)).limit(1),
  ])
  const free = plan.plan === 'free'
  const active = pages?.n ?? 0
  const day = (date: Date) => new Intl.DateTimeFormat('en-US', { timeZone: business.timezone, month: 'long', day: 'numeric', year: 'numeric' }).format(date)

  return (
    <div className="grid max-w-3xl gap-5">
      {params.error && errors[params.error] && <Alert variant="warning"><AlertDescription>{errors[params.error]}</AlertDescription></Alert>}
      {params.bought && (free
        ? <Alert variant="info"><AlertDescription>We’re still waiting for Stripe to confirm your payment. Refresh this page in a minute.</AlertDescription></Alert>
        : <Alert variant="success"><AlertDescription>Thank you! Pro is on, and it’s yours to keep.</AlertDescription></Alert>)}

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle>Your plan</CardTitle>
            {isStripeConfigured && !stripeLivemode && <StatusBadge tone="neutral">Test mode</StatusBadge>}
          </div>
        </CardHeader>
        <CardContent className="grid gap-1 text-sm">
          <p className="text-xl font-semibold">{plan.plan === 'free' ? 'Free' : plan.plan === 'pro' ? PRO.name : PAID_PLANS[plan.plan].name}</p>
          {plan.license?.source === 'stripe' && <p>You paid {formatCents(plan.license.amountCents)} on {day(plan.license.since)}. There’s nothing to renew or cancel.</p>}
          {!free && plan.license?.source !== 'stripe' && <p>This is on us. There’s nothing to pay or renew.</p>}
          {free && (
            <>
              <p className="text-muted-foreground">{active > 1 ? `${active} event types are on. They all keep working, but Free includes one, so you can’t turn on another.` : `${active} of 1 active event type used.`}</p>
              {last?.refundedAt && <p className="text-muted-foreground">Your Pro payment was refunded on {day(last.refundedAt)}.</p>}
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{free ? `Pro: ${formatCents(PRO.cents)}, once` : 'What you have'}</CardTitle>
          {free && <CardDescription>Pay one time and keep it. It isn’t a subscription.</CardDescription>}
        </CardHeader>
        <CardContent className="grid gap-5">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="text-muted-foreground border-b text-xs">
                <th scope="col" className="py-2 pr-3 font-medium"><span className="sr-only">Feature</span></th>
                <th scope="col" className="w-1/4 py-2 pr-3 font-medium">Free</th>
                <th scope="col" className="w-1/3 py-2 font-medium">Pro</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {FREE_VS_PRO.map((row) => (
                <tr key={row.feature} className="align-top">
                  <th scope="row" className="py-2.5 pr-3 font-normal">{row.feature}</th>
                  <td className="text-muted-foreground py-2.5 pr-3">{row.free}</td>
                  <td className="py-2.5 font-medium">{row.pro}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {free && (isStripeConfigured ? (
            <form action={buyPro.bind(null, business.id)} className="flex flex-wrap items-center gap-3">
              <SubmitButton pendingLabel="Opening checkout…">Get Pro for {formatCents(PRO.cents)}</SubmitButton>
              <span className="text-muted-foreground text-xs">You’ll pay by card on Stripe’s page.</span>
            </form>
          ) : <p className="text-muted-foreground text-sm">Pro isn’t on sale yet.</p>)}
        </CardContent>
      </Card>
    </div>
  )
}
