import type { Metadata } from 'next'
import { CountSiteVisit } from '@/components/booking/count-visit'
import { findInvitation } from '@/lib/team/invitations'
import { planCosts, planIn } from '@/lib/billing/wanted-plan'
import { safeNext } from '@/lib/validation'
import { linkIn, onboardingFor } from '@/lib/wanted-link'
import { SignUpForm } from '../forms'

export const metadata: Metadata = { title: 'Create your account' }

export default async function SignUpPage({ searchParams }: { searchParams: Promise<{ next?: string; link?: string | string[] }> }) {
  const { next: raw, link: typed } = await searchParams
  // The link they typed on the home page (D-183) goes with them, until it's in the box where they choose one.
  const next = raw ? safeNext(raw) : onboardingFor(typed)
  // Arriving from an invitation link: fill in the invited email and say which business they'll join.
  const token = next?.match(/^\/join\/([A-Za-z0-9_-]+)$/)?.[1]
  const invite = token ? await findInvitation(token) : null
  if (invite?.state === 'open') return <SignUpForm next={next} invite={{ businessName: invite.businessName, email: invite.email }} />
  const buying = planIn(next)
  return <><CountSiteVisit signUp /><SignUpForm next={next} link={linkIn(next)} buying={buying && planCosts(buying)} /></>
}
