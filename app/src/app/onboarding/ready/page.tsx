import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { CalendarDays, Check, ExternalLink } from 'lucide-react'
import { StatusHeader } from '@/components/booking/guest-frame'
import { CopyButton } from '@/components/copy-button'
import { SiteCard, SitePage } from '@/components/site-frame'
import { Button } from '@/components/ui/button'
import { bookingPath } from '@/lib/booking/links'
import { siteUrl } from '@/lib/env'
import { calendarAllowed, isGoogleCalendarConfigured, lookupConnection } from '@/lib/google/server'
import { createClient } from '@/lib/supabase/server'
import { requireWorkspace } from '@/lib/workspace'

export const metadata: Metadata = { title: 'Your link is live' }

/** The end of sign-up (D-077): the link, ready to copy, and the one thing worth doing next. */
export default async function LinkReadyPage() {
  const { user, business } = await requireWorkspace()
  if (business.kind !== 'personal') redirect('/app')
  const path = bookingPath(business.slug)
  const url = `${siteUrl}${path}`
  const { data: schedule } = await (await createClient()).from('availability_schedules').select('user_id').eq('user_id', user.id).maybeSingle()
  const calendarOpen = isGoogleCalendarConfigured && calendarAllowed(user.email)
  const connected = calendarOpen && (await lookupConnection(user.id)).connection?.status === 'active'
  const suggest = calendarOpen && !connected
  return (
    <SitePage>
      <SiteCard className="text-sm">
        <StatusHeader icon={Check} tone="success" title="Your link is live">Send it to anyone. They can book a 30-minute meeting with you{schedule ? ' in your weekly hours' : ', weekdays 9 to 5'}.</StatusHeader>
        <div className="bg-muted/50 flex min-w-0 items-center justify-between gap-3 rounded-lg border py-2.5 pr-2.5 pl-4">
          <p className="min-w-0 font-medium break-all">{url.replace(/^https?:\/\/(www\.)?/, '')}</p>
          <CopyButton text={url} />
        </div>
        <Button asChild variant="ghost" className="-my-2 justify-self-center"><a href={path} target="_blank" rel="noreferrer">See what guests see <ExternalLink aria-hidden="true" /></a></Button>
      </SiteCard>
      {suggest && (
        <SiteCard as="h2" title="Add Google Meet links" description="Connect Google Calendar and each booking gets its own Meet link and goes on your calendar. Nobody can book you when you’re busy." className="max-sm:border-t max-sm:pt-6">
          <Button asChild><a href="/api/google/connect"><CalendarDays aria-hidden="true" /> Connect Google Calendar</a></Button>
        </SiteCard>
      )}
      <Button asChild variant={suggest ? 'ghost' : 'default'} className="justify-self-center"><Link href="/app">{suggest ? 'Skip for now' : 'Go to your account'}</Link></Button>
    </SitePage>
  )
}
