import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { SiteCard, SitePage } from '@/components/site-frame'
import { createClient } from '@/lib/supabase/server'
import { getUser } from '@/lib/workspace'
import { openInvitationsFor } from '@/lib/team/invitations'
import { roleLabel } from '@/lib/roles'
import { DELETE_ACCOUNT_PATH, TEAM_UPGRADE_PATH } from '@/lib/settings-paths'
import { JoinButton } from '../(auth)/join/form'
import { checkoutPath, planCosts, wantedPlan } from '@/lib/billing/wanted-plan'
import { suggestLink } from '@/lib/booking/link-check'
import { wantedLink } from '@/lib/wanted-link'
import { BusinessForm, PersonalAccountForm } from './form'

export const metadata: Metadata = { title: 'Set up your booking link' }

export default async function OnboardingPage({ searchParams }: { searchParams: Promise<{ another?: string; personal?: string; link?: string | string[]; plan?: string | string[]; team?: string | string[] }> }) {
  // New people get a personal account (D-077). From the account menu, someone who already runs or works for
  // a business can add another one (?another=1, D-057), or their own personal page (?personal=1). Someone who
  // signed up for a team on the landing page also comes with ?another=1, and has no account yet (D-086).
  const params = await searchParams
  const another = params.another === '1'
  const addingPersonal = params.personal === '1'
  // Bought on the home page (D-190): they pay as soon as there's an account for it.
  const asked = wantedPlan(params)
  const wanted = asked?.plan === (another ? 'team' : 'pro') ? asked : null
  const user = await getUser()
  if (!user) redirect('/sign-in?next=/onboarding')
  const supabase = await createClient()
  const [{ data: accounts }, { data: profile }, { data: schedule }] = await Promise.all([
    supabase.from('memberships').select('role, business:businesses(kind)').eq('user_id', user.id).eq('status', 'active').returns<{ role: string; business: { kind: string } | null }[]>(),
    supabase.from('profiles').select('full_name').eq('id', user.id).maybeSingle<{ full_name: string | null }>(),
    supabase.from('availability_schedules').select('timezone').eq('user_id', user.id).maybeSingle<{ timezone: string }>(),
  ])
  const hasPersonal = accounts?.some((a) => a.business?.kind === 'personal') ?? false
  // Already made, so there's only the paying left.
  if (wanted && accounts?.some((a) => a.role === 'owner')) redirect(checkoutPath(wanted))
  if (accounts?.length && !another && !(addingPersonal && !hasPersonal)) redirect('/app')
  const firstBusiness = another && !accounts?.length
  // Someone on their own who's growing usually wants the link and event types they have, not a second account (D-133).
  const canUpgrade = another && hasPersonal && accounts?.length === 1
  const name = profile?.full_name ?? ''
  // D-060: someone invited by email who signed up without the link can still join from here.
  const confirmedEmail = user.email_confirmed_at && user.email ? user.email : null
  const invites = confirmedEmail ? await openInvitationsFor(confirmedEmail) : []
  return (
    <SitePage>
        {invites.length > 0 && (
          <SiteCard as="h2" title="You’ve been invited" description={<>Join a business that invited {user.email}. You can still create your own as well.</>}>
            {invites.map((inv) => (
              <div key={inv.id} className="grid gap-2">
                <p className="text-sm"><strong>{inv.businessName}</strong> <span className="text-muted-foreground">as {roleLabel[inv.role].toLowerCase()}</span></p>
                <JoinButton invitationId={inv.id} businessName={inv.businessName} />
              </div>
            ))}
          </SiteCard>
        )}
        <SiteCard title={firstBusiness ? 'Set up your team' : another ? 'Create another business' : 'Get your booking link'} description={wanted ? `${planCosts(wanted)} ${another ? 'Name your business' : 'Choose your link'}, then pay by card on Stripe’s page.` : firstBusiness ? 'Start with your business. It’s free until you add people.' : another ? 'It gets its own team, event types and settings. Your availability and calendar are shared, so you can’t be double-booked.' : 'Check these three things and you’re ready to share it.'}>{another ? <BusinessForm wanted={wanted} /> : <PersonalAccountForm wanted={wanted} name={name} suggested={wantedLink(params.link) || await suggestLink(name)} savedZone={schedule?.timezone} />}</SiteCard>
        {wanted && <p className="text-muted-foreground text-center text-sm">Not ready to pay? <Link href={another ? '/onboarding?another=1' : '/onboarding?personal=1'} className="text-primary font-medium hover:underline">Start free</Link></p>}
        {firstBusiness && !wanted && <p className="text-muted-foreground text-center text-sm">Just you? <Link href="/onboarding" className="text-primary font-medium hover:underline">Get a personal link instead</Link></p>}
        {canUpgrade && <p className="text-muted-foreground text-center text-sm">Want to keep your link and event types? <Link href={TEAM_UPGRADE_PATH} className="text-primary font-medium hover:underline">Upgrade your account to Team instead</Link></p>}
        {!accounts?.length && <p className="text-muted-foreground text-center text-sm">Don’t need an account after all? <Link href={DELETE_ACCOUNT_PATH} className="text-primary font-medium hover:underline">Delete it</Link></p>}
    </SitePage>
  )
}
