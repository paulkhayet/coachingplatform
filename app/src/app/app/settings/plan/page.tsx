import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { and, count, desc, eq } from 'drizzle-orm'
import { SubmitButton } from '@/components/submit-button'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { StatusBadge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { bookingPages, licenses } from '@/db/schema'
import { adminDb } from '@/db/server'
import { PRO, TEAM, planRows } from '@/lib/billing/plans'
import { activeMemberCount, workspacePlan } from '@/lib/billing/server'
import { formatCents } from '@/lib/booking/policy'
import { canManageTeam } from '@/lib/roles'
import { isStripeConfigured, stripeLivemode } from '@/lib/stripe/server'
import { requireWorkspace } from '@/lib/workspace'
import { zoomForHost } from '@/lib/zoom/server'
import { buyPro, buySeats } from './actions'
import { SeatsForm } from './seats-form'

export const metadata: Metadata = { title: 'Plan' }

const errors: Record<string, string> = {
  account: 'You switched accounts. Open Plan again from the right one.',
  checkout: 'We couldn’t open the payment page, and nothing was charged. Try again in a moment.',
  unavailable: 'Paid plans aren’t on sale yet.',
  have: 'You already have that, so there’s nothing more to pay.',
  seats: 'Choose how many people your team is for: a whole number, like 5.',
}
const seatCount = (n: number) => `${n} ${n === 1 ? 'seat' : 'seats'}`

/** Free or Pro for a personal account (D-083), Free or Team for a business (D-086). */
export default async function PlanPage({ searchParams }: { searchParams: Promise<{ error?: string; bought?: string }> }) {
  const [{ business, user, membership }, params] = await Promise.all([requireWorkspace(), searchParams])
  if (!canManageTeam(membership.role)) notFound()
  const [{ plan, personal, seats, bought }, people, [pages], [last], zoom] = await Promise.all([
    workspacePlan(business.id),
    activeMemberCount(business.id),
    adminDb().select({ n: count() }).from(bookingPages).where(and(eq(bookingPages.businessId, business.id), eq(bookingPages.active, true))),
    adminDb().select({ refundedAt: licenses.refundedAt }).from(licenses)
      .where(and(eq(licenses.businessId, business.id), eq(licenses.livemode, stripeLivemode), eq(licenses.status, 'refunded'))).orderBy(desc(licenses.refundedAt)).limit(1),
    zoomForHost(user.id),
  ])
  const free = plan === 'free'
  const active = pages?.n ?? 0
  const paidName = personal ? PRO.name : TEAM.name
  const given = seats - bought.reduce((sum, b) => sum + b.seats, 0)
  const day = (date: Date) => new Intl.DateTimeFormat('en-US', { timeZone: business.timezone, month: 'long', day: 'numeric', year: 'numeric' }).format(date)

  return (
    <div className="grid max-w-3xl gap-5">
      {params.error && Object.hasOwn(errors, params.error) && <Alert variant="warning"><AlertDescription>{errors[params.error]}</AlertDescription></Alert>}
      {params.bought && (free
        ? <Alert variant="info"><AlertDescription>We’re still waiting for Stripe to confirm your payment. Refresh this page in a minute.</AlertDescription></Alert>
        : <Alert variant="success"><AlertDescription>{personal ? 'Thank you! Pro is on, and it’s yours to keep.' : `Thank you! ${business.name} has ${seatCount(seats)}, yours to keep.`}</AlertDescription></Alert>)}

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle>Your plan</CardTitle>
            {isStripeConfigured && !stripeLivemode && <StatusBadge tone="neutral">Test mode</StatusBadge>}
          </div>
          {!personal && <CardDescription>For {business.name}.</CardDescription>}
        </CardHeader>
        <CardContent className="grid gap-1 text-sm">
          <p className="text-xl font-semibold">{free ? 'Free' : paidName}</p>
          {plan === 'team' && <p>{seatCount(seats)}, and {people} {people === 1 ? 'person' : 'people'} on your team{people > seats ? '. Everyone stays, but you need more seats before anyone else can join' : ''}.</p>}
          {bought.map((b) => <p key={b.since.getTime()}>You paid {formatCents(b.amountCents)}{personal ? '' : ` for ${seatCount(b.seats)}`} on {day(b.since)}.</p>)}
          {!free && given > 0 && <p>{personal || !bought.length ? 'This is' : `${seatCount(given)} ${given === 1 ? 'is' : 'are'}`} on us.</p>}
          {!free && <p className="text-muted-foreground">There’s nothing to renew or cancel.{personal ? '' : ' If someone leaves, their seat is free for the next person.'}</p>}
          {free && <p className="text-muted-foreground">{active > 1 ? `${active} event types are on. They all keep working, but Free includes one, so you can’t turn on another.` : `${active} of 1 active event type used.`}</p>}
          {free && last?.refundedAt && <p className="text-muted-foreground">Your {paidName} payment was refunded on {day(last.refundedAt)}.</p>}
        </CardContent>
      </Card>

      {!personal && !free && isStripeConfigured && (
        <Card>
          <CardHeader>
            <CardTitle>Add seats</CardTitle>
            <CardDescription>For when your team grows. Each one is {formatCents(TEAM.extra.cents)}, once.</CardDescription>
          </CardHeader>
          <CardContent><SeatsForm key={seats} have={seats} people={people} buy={buySeats.bind(null, business.id)} /></CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{!free ? 'What you have' : personal ? `Pro: ${formatCents(PRO.cents)}, once` : `Team: ${formatCents(TEAM.first.cents)} for the first person, ${formatCents(TEAM.extra.cents)} for each one after`}</CardTitle>
          {free && <CardDescription>Pay one time and keep it. It isn’t a subscription.</CardDescription>}
        </CardHeader>
        <CardContent className="grid gap-5">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="text-muted-foreground border-b text-xs">
                <th scope="col" className="py-2 pr-3 font-medium"><span className="sr-only">Feature</span></th>
                <th scope="col" className="w-1/4 py-2 pr-3 font-medium">Free</th>
                <th scope="col" className="w-1/3 py-2 font-medium">{paidName}</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {planRows({ personal, zoom: zoom.available }).map((row) => (
                <tr key={row.feature} className="align-top">
                  <th scope="row" className="py-2.5 pr-3 font-normal">{row.feature}</th>
                  <td className="text-muted-foreground py-2.5 pr-3">{row.free}</td>
                  <td className="py-2.5 font-medium">{row.paid}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {free && (!isStripeConfigured ? <p className="text-muted-foreground text-sm">{paidName} isn’t on sale yet.</p> : personal ? (
            <form action={buyPro.bind(null, business.id)} className="flex flex-wrap items-center gap-3">
              <SubmitButton pendingLabel="Opening checkout…">Get Pro for {formatCents(PRO.cents)}</SubmitButton>
              <span className="text-muted-foreground text-xs">You’ll pay by card on Stripe’s page.</span>
            </form>
          ) : <SeatsForm have={0} people={people} buy={buySeats.bind(null, business.id)} />)}
        </CardContent>
      </Card>
    </div>
  )
}
