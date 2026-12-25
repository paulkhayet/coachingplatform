import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { CalendarDays, Check, ExternalLink } from 'lucide-react'
import { Logo } from '@/components/brand'
import { StatusHeader } from '@/components/booking/guest-frame'
import { CopyButton } from '@/components/copy-button'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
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
  return (
    <main className="bg-muted/30 grid min-h-svh place-items-center p-6">
      <div className="grid w-full max-w-md justify-items-center gap-6">
        <Logo className="text-xl [&_svg]:size-7" />
        <Card className="w-full py-7">
          <CardContent className="grid gap-6">
            <StatusHeader icon={Check} tone="success" title="Your link is live">Send it to anyone. They can book a 30-minute meeting with you{schedule ? ' in your weekly hours' : ', weekdays 9 to 5'}.</StatusHeader>
            <div className="bg-muted/50 flex min-w-0 items-center justify-between gap-3 rounded-lg border py-2.5 pr-2.5 pl-4">
              <p className="min-w-0 text-sm font-medium break-all">{url.replace(/^https?:\/\/(www\.)?/, '')}</p>
              <CopyButton text={url} />
            </div>
            <Button asChild variant="ghost" className="-my-2 justify-self-center"><a href={path} target="_blank" rel="noreferrer">See what guests see <ExternalLink aria-hidden="true" /></a></Button>
          </CardContent>
        </Card>
        {calendarOpen && !connected && (
          <Card className="w-full">
            <CardHeader className="gap-1.5">
              <CardTitle className="flex items-center gap-2"><CalendarDays className="text-primary size-5 shrink-0" aria-hidden="true" /> Add Google Meet links</CardTitle>
              <CardDescription>Connect Google Calendar and each booking gets its own Meet link and goes on your calendar. Nobody can book you when you’re busy.</CardDescription>
            </CardHeader>
            <CardContent><Button asChild className="w-full"><a href="/api/google/connect">Connect Google Calendar</a></Button></CardContent>
          </Card>
        )}
        <Button asChild variant={calendarOpen && !connected ? 'ghost' : 'default'}><Link href="/app">{calendarOpen && !connected ? 'Skip for now' : 'Go to your account'}</Link></Button>
      </div>
    </main>
  )
}
