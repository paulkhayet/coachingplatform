import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { CalendarPlus } from 'lucide-react'
import { z } from 'zod'
import { coachOptions } from '@/app/app/booking-pages/hosts'
import { BookingDays, type BookingItem } from '@/components/booking/booking-list'
import { PhoneLink } from '@/components/phone-link'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { PageHeader } from '@/components/ui/page-header'
import { workspacePlan } from '@/lib/billing/server'
import { contactBookings, latestDetails, MOST_BOOKINGS, type ContactBooking } from '@/lib/booking/contacts'
import { createClient } from '@/lib/supabase/server'
import { guestZoneLabel, isTimeZone } from '@/lib/time-zones'
import { requireWorkspace } from '@/lib/workspace'
import { dayText } from '../days'
import { Notes } from './notes'

export const metadata: Metadata = { title: 'Contact' }

/** One person (D-169): what they've booked, what the team has written about them, and booking them again. */
export default async function ContactPage({ params }: { params: Promise<{ id: string }> }) {
  const { user, business, membership } = await requireWorkspace()
  const [{ id }, { limits, personal }] = await Promise.all([params, workspacePlan(business.id)])
  if (!limits.contacts) redirect('/app/contacts')
  if (!z.uuid().safeParse(id).success) notFound()
  const all = await contactBookings(business.id, id)
  if (!all) return <Alert variant="destructive"><AlertDescription>Couldn’t load this person. Refresh the page to try again.</AlertDescription></Alert>
  if (!all.length) notFound()
  const them = latestDetails(all)
  const supabase = await createClient()
  const [{ data: note }, hosts] = await Promise.all([
    supabase.from('contact_notes').select('note, updated_at, updated_by, by:profiles(full_name)').eq('business_id', business.id).eq('guest_email', them.email).maybeSingle<{ note: string; updated_at: string; updated_by: string | null; by: { full_name: string | null } | null }>(),
    personal ? null : coachOptions(business.id),
  ])

  const now = new Date()
  const held = (b: ContactBooking) => b.status !== 'confirmed' && b.hold_expires_at !== null && new Date(b.hold_expires_at) > now
  const coming = all.filter((b) => new Date(b.ends_at) > now && (b.status === 'confirmed' || held(b))).reverse()
  const earlier = all.filter((b) => !coming.includes(b))
  const [had, cancelled, missed] = [all.filter((b) => b.status === 'confirmed'), all.filter((b) => b.status === 'cancelled' && (!b.needs_approval || b.approved_at)), all.filter((b) => b.no_show_at)]
  const first = them.name.split(' ')[0]
  const count = (n: number, one: string, many: string) => n > 0 && `${n} ${n === 1 ? one : many}`
  const item = (b: ContactBooking): BookingItem => {
    const off = b.status !== 'confirmed' && !held(b)
    return {
      id: b.id,
      href: `/app/bookings/${b.id}`,
      start: new Date(b.starts_at),
      end: new Date(b.ends_at),
      name: b.title,
      label: b.title,
      off,
      details: [hosts && `With ${b.host_membership_id === membership.id ? 'you' : hosts.find((h) => h.id === b.host_membership_id)?.name ?? 'a former member'}`],
      badges: <>
        {b.status === 'requested' && held(b) && <Badge variant="outline">Waiting for an answer</Badge>}
        {b.status === 'pending_payment' && held(b) && <Badge variant="outline">Waiting for payment</Badge>}
        {off && <Badge variant="outline">{b.status !== 'cancelled' ? (b.approved_at ? 'Not paid in time' : 'Request ran out') : b.needs_approval && !b.approved_at ? (b.cancelled_by === 'guest' ? 'Request taken back' : 'Request declined') : `Cancelled by ${b.cancelled_by === 'guest' ? first : personal ? 'you' : 'the host'}`}</Badge>}
        {b.no_show_at && <Badge variant="outline">No-show</Badge>}
      </>,
    }
  }
  const list = (which: ContactBooking[]) => <BookingDays bookings={which.map(item)} timeZone={business.timezone} now={now} />

  return (
    <div className="grid max-w-2xl grid-cols-1 gap-6">
      <PageHeader title={them.name} back={{ href: '/app/contacts', label: 'Contacts' }} actions={<Button asChild><Link href={`/app/bookings/new?for=${them.id}`}><CalendarPlus aria-hidden="true" /> Book {first} again</Link></Button>}>
        {[count(had.length, 'booking', 'bookings') || 'Nothing booked', count(cancelled.length, 'cancelled', 'cancelled'), count(missed.length, 'no-show', 'no-shows'), `Since ${dayText(new Date(them.since), business.timezone, now)}`].filter(Boolean).join(' · ')}
      </PageHeader>
      <Card>
        <CardContent>
          <dl className="grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2">
            <div><dt className="text-muted-foreground text-xs">Email</dt><dd className="mt-0.5"><a href={`mailto:${them.email}`} className="text-primary break-all hover:underline">{them.email}</a></dd></div>
            {them.phone && <div><dt className="text-muted-foreground text-xs">Phone</dt><dd className="mt-0.5"><PhoneLink number={them.phone} /></dd></div>}
            {isTimeZone(them.timezone) && <div><dt className="text-muted-foreground text-xs">Their time zone</dt><dd className="mt-0.5">{guestZoneLabel(them.timezone)}</dd></div>}
          </dl>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle><h2>Private notes</h2></CardTitle></CardHeader>
        <CardContent>
          <Notes bookingId={them.id} note={note?.note ?? ''} at={note?.updated_at ?? null} who={personal ? `Only you can see these. ${first} never does.` : `Only your team can see these. ${first} never does.`}
            changed={note && !personal ? `Last changed by ${note.updated_by === user.id ? 'you' : note.by?.full_name ?? 'a former member'}, ${dayText(new Date(note.updated_at), business.timezone, now)}` : undefined} />
        </CardContent>
      </Card>
      {coming.length > 0 && (
        <Card>
          <CardHeader><CardTitle><h2>Coming up</h2></CardTitle></CardHeader>
          <CardContent>{list(coming)}</CardContent>
        </Card>
      )}
      {earlier.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle><h2>Before</h2></CardTitle>
            {all.length === MOST_BOOKINGS && <CardDescription>The latest {MOST_BOOKINGS}. Search for them in Bookings to see the rest.</CardDescription>}
          </CardHeader>
          <CardContent>{list(earlier)}</CardContent>
        </Card>
      )}
    </div>
  )
}
