import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { and, count, desc, eq } from 'drizzle-orm'
import { SubmitButton } from '@/components/submit-button'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { StatusBadge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { bookingPages, licenses } from '@/db/schema'
import { adminDb } from '@/db/server'
import { PRO, TEAM, planRows } from '@/lib/billing/plans'
import { activeMemberCount, workspacePlan } from '@/lib/billing/server'
import { formatCents } from '@/lib/booking/policy'
import { canManageTeam } from '@/lib/roles'
import { TEAM_UPGRADE_PATH } from '@/lib/settings-paths'
import { isStripeConfigured, stripeLivemode } from '@/lib/stripe/server'
import { cn } from '@/lib/utils'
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

/** Free or Pro for a personal account (D-083), which can become a team's (D-133). Free or Team for a business (D-086). */
export default async function PlanPage({ searchParams }: { searchParams: Promise<{ error?: string; bought?: string }> }) {
  const [{ business, user, membership }, params] = await Promise.all([requireWorkspace(), searchParams])
  if (!canManageTeam(membership.role)) notFound()
  const [{ plan, personal, seats, bought }, people, [pages], [last], zoom] = await Promise.all([
    workspacePlan(business.id),
    activeMemberCount(business.id),
    adminDb().select({ n: count() }).from(bookingPages).where(and(eq(bookingPages.businessId, business.id), eq(bookingPages.active, true), eq(bookingPages.forClientLink, false))),
    adminDb().select({ refundedAt: licenses.refundedAt }).from(licenses)
      .where(and(eq(licenses.businessId, business.id), eq(licenses.livemode, stripeLivemode), eq(licenses.status, 'refunded'))).orderBy(desc(licenses.refundedAt)).limit(1),
    zoomForHost(user.id),
  ])
  const free = plan === 'free'
  const active = pages?.n ?? 0
  const paidName = personal ? PRO.name : TEAM.name
  const given = seats - bought.reduce((sum, b) => sum + b.seats, 0)
  const day = (date: Date) => new Intl.DateTimeFormat('en-US', { timeZone: business.timezone, month: 'long', day: 'numeric', year: 'numeric' }).format(date)

  const teamCard = personal && isStripeConfigured && (
    <Card>
      <CardHeader>
        <CardTitle>Working with other people?</CardTitle>
        <CardDescription>Upgrade to {TEAM.name}, and keep your link, event types and bookings. {free
          ? `It’s ${formatCents(TEAM.first.cents)} once for you, and ${formatCents(TEAM.extra.cents)} once for each person you add.`
          : `${PRO.name} counts as the first person, so you only pay ${formatCents(TEAM.extra.cents)} once for each person you add.`}</CardDescription>
      </CardHeader>
      <CardContent><Button asChild variant="outline"><Link href={TEAM_UPGRADE_PATH}>Upgrade to {TEAM.name}</Link></Button></CardContent>
    </Card>
  )

  return (
    <div className="grid max-w-3xl grid-cols-1 gap-5">
      {params.error && Object.hasOwn(errors, params.error) && <Alert variant="warning"><AlertDescription>{errors[params.error]}</AlertDescription></Alert>}
      {params.bought && (free || (personal && params.bought === 'team')
        ? <Alert variant="info"><AlertDescription>We’re still waiting for Stripe to confirm your payment. Refresh this page in a minute.</AlertDescription></Alert>
        : <Alert variant="success"><AlertDescription>{personal ? 'Thank you! Pro is on, and it’s yours to keep.' : <p>
            Thank you! {business.name} has {seatCount(seats)}, yours to keep.{people < seats && <> Next, <Link href="/app/team" className="font-medium underline underline-offset-4">invite your team</Link>.</>}
          </p>}</AlertDescription></Alert>)}

      <Card>
        <CardContent className="grid gap-1 text-sm">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <h2 className="text-xl font-semibold tracking-tight">{free ? 'You’re on Free' : `You’re on ${paidName}`}</h2>
            {isStripeConfigured && !stripeLivemode && <StatusBadge tone="neutral">Test mode</StatusBadge>}
          </div>
          {!personal && free && <p>For {business.name}.</p>}
          {plan === 'team' && <p>{business.name} has {seatCount(seats)}, and {people} {people === 1 ? 'person' : 'people'} on the team{people > seats ? '. Everyone stays, but you need more seats before anyone else can join' : ''}.</p>}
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
      {!free && teamCard}

      <Card>
        <CardHeader>
          <CardTitle>{free ? paidName : 'What you have'}</CardTitle>
          {free && <CardDescription>Pay one time and keep it. It isn’t a subscription.</CardDescription>}
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-6">
          {free && <>
            <p className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-3xl font-semibold tracking-tight tabular-nums">{formatCents(personal ? PRO.cents : TEAM.first.cents)}</span>
              <span className="text-muted-foreground text-sm">{personal ? 'once' : `once for the first person, ${formatCents(TEAM.extra.cents)} for each one after`}</span>
            </p>
            {!isStripeConfigured ? <p className="text-muted-foreground text-sm">{paidName} isn’t on sale yet.</p> : personal ? (
              <form action={buyPro.bind(null, business.id)} className="-mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
                <SubmitButton pendingLabel="Opening checkout…">Get Pro for {formatCents(PRO.cents)}</SubmitButton>
                <span className="text-muted-foreground text-xs">You’ll pay by card on Stripe’s page.</span>
              </form>
            ) : <SeatsForm have={0} people={people} buy={buySeats.bind(null, business.id)} />}
          </>}
          {/* On a phone each row becomes its own little block, so nothing is squeezed into a column. */}
          <table className={cn('w-full text-left text-sm max-sm:block', free && 'border-t')}>
            <thead className="max-sm:sr-only">
              <tr className="text-muted-foreground border-b text-xs">
                <th scope="col" className="py-2.5 pr-3 font-medium"><span className="sr-only">Feature</span></th>
                <th scope="col" className="w-1/5 py-2.5 pr-3 font-medium">Free</th>
                <th scope="col" className="w-2/5 py-2.5 font-medium">{paidName}</th>
              </tr>
            </thead>
            <tbody className="divide-y max-sm:block">
              {planRows({ personal, zoom: zoom.available }).map((row) => (
                <tr key={row.feature} className="align-top max-sm:grid max-sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] max-sm:gap-x-4 max-sm:gap-y-1 max-sm:py-3">
                  <th scope="row" className="font-medium max-sm:col-span-2 sm:py-3 sm:pr-4">{row.feature}</th>
                  <td className="text-muted-foreground sm:py-3 sm:pr-3"><span className="block text-xs sm:hidden">Free</span>{row.free}</td>
                  <td className="sm:py-3"><span className="text-muted-foreground block text-xs sm:hidden">{paidName}</span>{row.paid}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {/* On Free, Pro is what most people want. After that, this is the only thing left to buy. */}
      {free && teamCard}
    </div>
  )
}
