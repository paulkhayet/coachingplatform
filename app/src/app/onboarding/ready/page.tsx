import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { CalendarDays, Check, ExternalLink } from 'lucide-react'
import { StatusHeader } from '@/components/booking/guest-frame'
import { CopyButton } from '@/components/copy-button'
import { SiteCard, SitePage } from '@/components/site-frame'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { workspacePlan } from '@/lib/billing/server'
import { bookingPath } from '@/lib/booking/links'
import { hostSendsLink } from '@/lib/booking/meeting'
import { siteUrl } from '@/lib/env'
import { openTo } from '@/lib/calendars'
import { hasActive, lookupAccounts } from '@/lib/calendars/accounts'
import { createClient } from '@/lib/supabase/server'
import { requireWorkspace } from '@/lib/workspace'

export const metadata: Metadata = { title: 'Your link is live' }

/** The end of sign-up (D-077): the link, ready to copy, and the one thing worth doing next. */
export default async function LinkReadyPage({ searchParams }: { searchParams: Promise<{ bought?: string }> }) {
  const { user, business } = await requireWorkspace()
  if (business.kind !== 'personal') redirect('/app')
  const paid = (await searchParams).bought ? (await workspacePlan(business.id)).plan === 'pro' : null
  const path = bookingPath(business.slug)
  const url = `${siteUrl}${path}`
  const supabase = await createClient()
  const [{ data: schedule }, { data: pages }] = await Promise.all([
    supabase.from('availability_schedules').select('user_id').eq('user_id', user.id).maybeSingle(),
    supabase.from('booking_pages').select('id, location_type, location_detail').eq('business_id', business.id).eq('active', true).eq('for_client_link', false).returns<{ id: string; location_type: string; location_detail: string | null }[]>(),
  ])
  // The ready-made meeting has no link of its own yet.
  const unlinked = pages?.find((p) => hostSendsLink({ locationType: p.location_type, locationDetail: p.location_detail }))
  const calendarOpen = openTo(user.email).includes('google')
  const connected = calendarOpen && hasActive((await lookupAccounts(user.id)).accounts)
  const suggest = calendarOpen && !connected
  return (
    <SitePage>
      {paid === true && <Alert variant="success"><AlertDescription>Thank you! Pro is on, and it’s yours to keep.</AlertDescription></Alert>}
      {paid === false && <Alert variant="info"><AlertDescription>We’re still waiting for Stripe to confirm your payment. Pro turns on by itself once it does.</AlertDescription></Alert>}
      <SiteCard className="text-sm">
        <StatusHeader icon={Check} tone="success" title="Your link is live">Send it to anyone. They can book a 30-minute meeting with you{schedule ? ' in your weekly hours' : ', weekdays 9 to 5'}.</StatusHeader>
        <div className="bg-muted/50 flex min-w-0 items-center justify-between gap-3 rounded-lg border py-2.5 pr-2.5 pl-4">
          <p className="min-w-0 font-medium [overflow-wrap:anywhere]">{siteUrl.replace(/^https?:\/\/(www\.)?/, '')}/<wbr />{path.slice(1)}</p>
          <CopyButton text={url} />
        </div>
        <Button asChild variant="ghost" className="-my-2 justify-self-center"><a href={path} target="_blank" rel="noreferrer">See what guests see <ExternalLink aria-hidden="true" /></a></Button>
      </SiteCard>
      {suggest && (
        <SiteCard as="h2" title="Add Google Meet links" description="Connect Google Calendar and each booking gets its own Meet link and goes on your calendar. Nobody can book you when you’re busy." className="max-sm:border-t max-sm:pt-6">
          <Button asChild><a href="/api/google/connect"><CalendarDays aria-hidden="true" /> Connect Google Calendar</a></Button>
          {unlinked && <p className="text-muted-foreground text-center text-sm text-pretty">Meeting by phone, in person or with your own link? <Link href={`/app/booking-pages/${unlinked.id}`} className="text-primary font-medium hover:underline">Change where you meet</Link></p>}
        </SiteCard>
      )}
      <div className="grid justify-items-center gap-1 text-center">
        <Button asChild variant={suggest ? 'ghost' : 'default'}><Link href="/app">{suggest ? 'Skip for now' : 'Go to your account'}</Link></Button>
        {suggest && unlinked && <p className="text-muted-foreground text-xs text-pretty">You’ll need to email each guest a meeting link yourself.</p>}
      </div>
    </SitePage>
  )
}
