import type { Metadata } from 'next'
import Link from 'next/link'
import { z } from 'zod'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { PageHeader } from '@/components/ui/page-header'
import { contactBookings, latestDetails } from '@/lib/booking/contacts'
import { formatCents } from '@/lib/booking/policy'
import { MAX_LOOKAHEAD_DAYS } from '@/lib/booking/when'
import { requireWorkspace } from '@/lib/workspace'
import { addBooking } from './actions'
import { ChoiceLinks as Links } from './choices'
import { AddBookingForm } from './form'
import { bookingChoices } from './options'

export const metadata: Metadata = { title: 'Book for a guest' }

/** The host's side books a time for someone, for example after a phone call (D-106). */
export default async function AddBookingPage({ searchParams }: { searchParams: Promise<{ type?: string; length?: string; host?: string; for?: string }> }) {
  const { business, membership } = await requireWorkspace()
  const params = await searchParams
  // Someone who has booked before (D-169): their details, and what they had last time, to start from.
  const before = z.uuid().safeParse(params.for).success ? await contactBookings(business.id, params.for!) : null
  const guest = before?.length ? latestDetails(before) : undefined
  const { types, type, lengths, length, host, page, askPhone, times, others, tz } = await bookingChoices(business, membership, { type: params.type ?? before?.find((b) => b.booking_page_id)?.booking_page_id ?? undefined, minutes: Number(params.length), host: params.host })
  const href = (o: { type?: string; length?: number; host?: string }) => {
    const q = new URLSearchParams(Object.entries({ for: guest?.id, type: type?.id, length: lengths.length > 1 ? length?.minutes : undefined, host: type?.host ? undefined : host, ...o }).flatMap(([k, v]) => (v ? [[k, String(v)]] : [])))
    return `/app/bookings/new?${q}`
  }

  return (
    <div className="grid max-w-2xl grid-cols-1 gap-6">
      <PageHeader help="book-for-a-guest" title={guest ? `Book ${guest.name} again` : 'Book for a guest'} back={guest ? { href: `/app/contacts/${guest.id}`, label: guest.name } : { href: '/app/bookings', label: 'Bookings' }}>{guest ? 'Choose what and when.' : 'For someone who asked you directly, like on the phone.'} We’ll email them the confirmation, with a link to change or cancel it.</PageHeader>
      {types.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">There’s nothing to book yet</CardTitle>
            <CardDescription>You need an event type that’s live and that you host.</CardDescription>
          </CardHeader>
          <CardContent><Button asChild variant="outline"><Link href="/app/booking-pages">Event types</Link></Button></CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="grid grid-cols-1 gap-5">
            {types.length > 1 && <Links label="Event type" options={types.map((t) => ({ label: t.label, href: href({ type: t.id, length: undefined, host: undefined }), current: t.id === type?.id }))} />}
            {type && !page && <Alert variant="warning"><AlertDescription>Nobody can host this event type right now. Check who hosts it in <Link href={`/app/booking-pages/${type.id}`} className="underline">its settings</Link>.</AlertDescription></Alert>}
            {type && page && times && <>
              {types.length === 1 && <p className="font-medium break-words">{type.title}</p>}
              {lengths.length > 1 && <Links label="Length" options={lengths.map((o) => ({ label: `${o.minutes} minutes`, href: href({ length: o.minutes }), current: o === length }))} />}
              {type.choose.length > 0 && <Links label="Host" options={[{ label: 'Whoever’s free', href: href({ host: undefined }), current: !host }, ...type.choose.map((p) => ({ label: p.name, href: href({ host: p.id }), current: p.id === host }))]} />}
              <div className="grid gap-1.5">
                <p className="text-sm font-medium">Time</p>
                <p className="text-muted-foreground text-sm">Any free time in the next {MAX_LOOKAHEAD_DAYS} days. Your minimum notice and daily limit don’t apply here.</p>
              </div>
              <AddBookingForm key={href({})} starts={times.starts.map((s) => s.toISOString())} others={typeof others === 'string' ? others : others.map((s) => s.toISOString())} calendarUnavailable={times.calendarUnavailable} tz={tz!} askPhone={askPhone} guest={guest}
                price={length.priceCents === null ? undefined : formatCents(length.priceCents)} action={addBooking.bind(null, { type: type.id, minutes: length.minutes, host })} />
            </>}
          </CardContent>
        </Card>
      )}
    </div>
  )
}
