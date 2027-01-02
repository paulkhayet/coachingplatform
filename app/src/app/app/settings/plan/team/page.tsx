import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { ArrowLeft, Check } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { TextField } from '@/components/ui/field'
import { MIN_UPGRADE_SIZE, PRO, TEAM, chosenSeats } from '@/lib/billing/plans'
import { workspacePlan } from '@/lib/billing/server'
import { bookingPath } from '@/lib/booking/links'
import { formatCents } from '@/lib/booking/policy'
import { canManageTeam } from '@/lib/roles'
import { PLAN_PATH } from '@/lib/settings-paths'
import { isStripeConfigured } from '@/lib/stripe/server'
import { requireWorkspace } from '@/lib/workspace'
import { upgradeToTeam } from '../actions'
import { SeatsForm } from '../seats-form'

export const metadata: Metadata = { title: 'Upgrade to Team' }

const errors: Record<string, string> = {
  name: 'Enter your team’s name, from 2 to 80 characters.',
  seats: 'Choose how many people your team is for: a whole number, like 5.',
}

/** Turns a personal account into a team's, for the people being added to it (D-133). */
export default async function TeamUpgradePage({ searchParams }: { searchParams: Promise<{ error?: string; team?: string | string[] }> }) {
  const [{ business, membership }, { error, team }] = await Promise.all([requireWorkspace(), searchParams])
  if (!canManageTeam(membership.role)) notFound()
  if (business.kind !== 'personal' || !isStripeConfigured) redirect(PLAN_PATH)
  const pro = (await workspacePlan(business.id)).plan === 'pro'
  const extra = formatCents(TEAM.extra.cents)
  return (
    <div className="grid max-w-3xl grid-cols-1 gap-5">
      <Link href={PLAN_PATH} className="text-muted-foreground hover:text-foreground -my-1 flex items-center gap-1.5 justify-self-start py-1 text-sm"><ArrowLeft className="size-4" aria-hidden="true" /> Plan</Link>
      {error && Object.hasOwn(errors, error) && <Alert variant="warning"><AlertDescription>{errors[error]}</AlertDescription></Alert>}
      <Card>
        <CardHeader>
          <CardTitle>Upgrade to {TEAM.name}</CardTitle>
          <CardDescription>{pro
            ? `You already have ${PRO.name}, and it counts as the first person. You only pay for the people you add: ${extra} each, once.`
            : `${formatCents(TEAM.first.cents)} once for you, and ${extra} once for each person you add. It isn’t a subscription.`}</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-6">
          <SeatsForm upgrade size={chosenSeats(team, MIN_UPGRADE_SIZE)} have={pro ? 1 : 0} people={1} buy={upgradeToTeam.bind(null, business.id)}>
            <TextField id="team-name" name="name" label="Team name" required minLength={2} maxLength={80} autoComplete="organization" placeholder="Northside Studio" fieldClassName="sm:max-w-md"
              hint="Guests see this in place of your name and photo. You can add a logo afterwards." />
          </SeatsForm>
          <div className="grid gap-3 border-t pt-6 text-sm">
            <h2 className="font-medium">What happens to your account</h2>
            <ul className="text-muted-foreground grid gap-2">
              {[
                `Your link is still schedulefa.st${bookingPath(business.slug)}, so it works everywhere you’ve shared it.`,
                'Your event types, bookings, hours, calendar and Stripe stay as they are.',
                `You get a Team page, where you invite people. ${pro ? `You keep everything in ${PRO.name}, and they get it too.` : `Everyone gets everything in ${PRO.name}.`}`,
              ].map((line) => <li key={line} className="flex gap-2.5"><Check className="text-primary mt-0.5 size-4 shrink-0" aria-hidden="true" /><span className="min-w-0 break-words">{line}</span></li>)}
            </ul>
            <p className="text-muted-foreground">This can’t be undone: a team account can’t go back to being a personal one.</p>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
