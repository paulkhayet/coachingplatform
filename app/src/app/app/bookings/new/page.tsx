import type { Metadata } from 'next'
import Link from 'next/link'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { lengthOptions, pageForLength } from '@/lib/booking/lengths'
import { formatCents } from '@/lib/booking/policy'
import { findPublicPage, timesToBook } from '@/lib/booking/server'
import { cn } from '@/lib/utils'
import { requireWorkspace } from '@/lib/workspace'
import { addBooking } from './actions'
import { AddBookingForm } from './form'
import { bookableTypes } from './options'

export const metadata: Metadata = { title: 'Book for a guest' }

interface Choice {
  label: string
  href: string
  current: boolean
}

function Choices({ label, choices }: { label: string; choices: Choice[] }) {
  return (
    <nav aria-label={label} className="grid gap-1.5">
      <p className="text-sm font-medium">{label}</p>
      <div className="flex flex-wrap gap-2">
        {choices.map((c) => (
          <Link key={c.href} href={c.href} scroll={false} prefetch={false} aria-current={c.current ? 'true' : undefined}
            className={cn('max-w-full rounded-md border px-3 py-1.5 text-sm break-words transition-colors', c.current ? 'border-primary bg-primary text-primary-foreground' : 'hover:border-primary/50')}>{c.label}</Link>
        ))}
      </div>
    </nav>
  )
}

/** The host's side books a time for someone, for example after a phone call (D-106). */
export default async function AddBookingPage({ searchParams }: { searchParams: Promise<{ type?: string; length?: string; host?: string }> }) {
  const { business, membership } = await requireWorkspace()
  const [params, types] = await Promise.all([searchParams, bookableTypes(business.id, membership)])
  const type = types.length === 1 ? types[0] : types.find((t) => t.id === params.type)
  const pub = type ? await findPublicPage(business.slug, type.slug) : null
  const lengths = pub ? lengthOptions(pub.page) : []
  const length = lengths.find((o) => String(o.minutes) === params.length) ?? lengths[0]
  const host = type?.host ?? type?.choose.find((p) => p.id === params.host)?.id
  const page = pub && pageForLength(pub.page, length)
  const times = page && await timesToBook(page, host)
  const href = (o: { type?: string; length?: number; host?: string }) => {
    const q = new URLSearchParams(Object.entries({ type: type?.id, length: lengths.length > 1 ? length?.minutes : undefined, host: type?.host ? undefined : host, ...o }).flatMap(([k, v]) => (v ? [[k, String(v)]] : [])))
    return `/app/bookings/new?${q}`
  }

  return (
    <div className="grid max-w-2xl gap-5">
      <div>
        <Link href="/app/bookings" className="text-muted-foreground text-sm hover:underline">← Bookings</Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">Book for a guest</h1>
        <p className="text-muted-foreground mt-1 text-sm">For someone who asked you directly, like on the phone. We’ll email them the confirmation, with a link to change or cancel it.</p>
      </div>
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
          <CardContent className="grid gap-5">
            {types.length > 1 && <Choices label="Event type" choices={types.map((t) => ({ label: t.title, href: href({ type: t.id, length: undefined, host: undefined }), current: t.id === type?.id }))} />}
            {type && !page && <Alert variant="warning"><AlertDescription>Nobody can host this event type right now. Check who hosts it in <Link href={`/app/booking-pages/${type.id}`} className="underline">its settings</Link>.</AlertDescription></Alert>}
            {type && page && times && <>
              {types.length === 1 && <p className="font-medium break-words">{type.title}</p>}
              {lengths.length > 1 && <Choices label="Length" choices={lengths.map((o) => ({ label: `${o.minutes} minutes`, href: href({ length: o.minutes }), current: o === length }))} />}
              {type.choose.length > 0 && <Choices label="Host" choices={[{ label: 'Whoever’s free', href: href({ host: undefined }), current: !host }, ...type.choose.map((p) => ({ label: p.name, href: href({ host: p.id }), current: p.id === host }))]} />}
              <div className="grid gap-1.5">
                <p className="text-sm font-medium">Time</p>
                <p className="text-muted-foreground text-sm">Any free time in the next 60 days. Your minimum notice and daily limit don’t apply here.</p>
              </div>
              {times.starts.length > 0
                ? <AddBookingForm key={href({})} starts={times.starts.map((s) => s.toISOString())} tz={pub.business.timezone} askPhone={page.locationType === 'phone'} action={addBooking.bind(null, { type: type.id, minutes: length.minutes, host })} />
                : <p className="text-sm">{times.calendarUnavailable ? 'Google Calendar can’t be checked right now, so we can’t show times. Please try again in a few minutes.' : 'There are no free times in the next 60 days.'}</p>}
              {length.priceCents !== null && <p className="text-muted-foreground text-sm">Guests usually pay {formatCents(length.priceCents)} for this. A booking you add is free, so collect the money yourself if you want it.</p>}
            </>}
          </CardContent>
        </Card>
      )}
    </div>
  )
}
