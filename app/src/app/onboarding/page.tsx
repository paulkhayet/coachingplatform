import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Logo } from '@/components/brand'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { familyLinks } from '@/lib/family/access'
import { openFamilyInvitesFor } from '@/lib/family/invitations'
import { FamilyJoinButton } from '../(auth)/family/join/form'
import { createClient } from '@/lib/supabase/server'
import { getUser } from '@/lib/workspace'
import { openInvitationsFor } from '@/lib/team/invitations'
import { roleLabel } from '@/lib/roles'
import { JoinButton } from '../(auth)/join/form'
import { suggestLink } from '@/lib/booking/link-check'
import { BusinessForm, PersonalAccountForm } from './form'

export const metadata: Metadata = { title: 'Set up your booking link' }

export default async function OnboardingPage({ searchParams }: { searchParams: Promise<{ another?: string; personal?: string }> }) {
  // New people get a personal account (D-077). From the account menu, someone who already runs or works for
  // a business can add another one (?another=1, D-057), or their own personal page (?personal=1). Someone who
  // signed up for a team on the landing page also comes with ?another=1, and has no account yet (D-086).
  const params = await searchParams
  const another = params.another === '1'
  const addingPersonal = params.personal === '1'
  const user = await getUser()
  if (!user) redirect('/sign-in?next=/onboarding')
  const supabase = await createClient()
  const [{ data: accounts }, { data: profile }, { data: schedule }] = await Promise.all([
    supabase.from('memberships').select('business:businesses(kind)').eq('user_id', user.id).eq('status', 'active').returns<{ business: { kind: string } | null }[]>(),
    supabase.from('profiles').select('full_name').eq('id', user.id).maybeSingle<{ full_name: string | null }>(),
    supabase.from('availability_schedules').select('timezone').eq('user_id', user.id).maybeSingle<{ timezone: string }>(),
  ])
  const hasPersonal = accounts?.some((a) => a.business?.kind === 'personal') ?? false
  if (accounts?.length && !another && !(addingPersonal && !hasPersonal)) redirect('/app')
  const firstBusiness = another && !accounts?.length
  const name = profile?.full_name ?? ''
  // D-060: someone invited by email who signed up without the link can still join from here.
  const confirmedEmail = user.email_confirmed_at && user.email ? user.email : null
  const [invites, familyInvites, links] = await Promise.all([
    confirmedEmail ? openInvitationsFor(confirmedEmail) : [],
    confirmedEmail ? openFamilyInvitesFor(confirmedEmail) : [],
    familyLinks(user.id),
  ])
  return (
    <main className="bg-muted/30 grid min-h-svh place-items-center p-6">
      <div className="grid w-full max-w-md justify-items-center gap-6">
        <Logo className="text-xl [&_svg]:size-7" />
        {(familyInvites.length > 0 || links.length > 0) && (
          // D-073: parents and guardians usually just want their family portal, not a business.
          <Card className="w-full">
            <CardHeader>
              <CardTitle className="text-xl">Your family portal</CardTitle>
              <CardDescription>See sessions, meeting links and credits for the students you follow.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4">
              {familyInvites.map((inv) => (
                <div key={inv.id} className="grid gap-2">
                  <p className="text-sm"><strong>{inv.clientName}</strong> <span className="text-muted-foreground">with {inv.businessName}</span></p>
                  <FamilyJoinButton accessId={inv.id} label="Accept and open the portal" />
                </div>
              ))}
              {links.length > 0 && <Button asChild variant="outline"><Link href="/family">Go to your family portal</Link></Button>}
            </CardContent>
          </Card>
        )}
        {invites.length > 0 && (
          <Card className="w-full">
            <CardHeader>
              <CardTitle className="text-xl">You’ve been invited</CardTitle>
              <CardDescription>Join a business that invited {user.email}. You can still create your own as well.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4">
              {invites.map((inv) => (
                <div key={inv.id} className="grid gap-2">
                  <p className="text-sm"><strong>{inv.businessName}</strong> <span className="text-muted-foreground">as {roleLabel[inv.role].toLowerCase()}</span></p>
                  <JoinButton invitationId={inv.id} businessName={inv.businessName} />
                </div>
              ))}
            </CardContent>
          </Card>
        )}
        <Card className="w-full">
          <CardHeader>
            <CardTitle className="text-xl">{firstBusiness ? 'Set up your team' : another ? 'Create another business' : 'Get your booking link'}</CardTitle>
            <CardDescription>{firstBusiness ? 'Start with your business. It’s free until you add people.' : another ? 'It gets its own team, event types and settings. Your availability and calendar are shared, so you can’t be double-booked.' : 'Check these three things and you’re ready to share it.'}</CardDescription>
          </CardHeader>
          <CardContent>{another ? <BusinessForm /> : <PersonalAccountForm name={name} suggested={await suggestLink(name)} savedZone={schedule?.timezone} />}</CardContent>
        </Card>
        {firstBusiness && <p className="text-muted-foreground text-sm">Just you? <Link href="/onboarding" className="text-primary font-medium hover:underline">Get a personal link instead</Link></p>}
      </div>
    </main>
  )
}
