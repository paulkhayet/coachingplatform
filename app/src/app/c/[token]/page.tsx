import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { CalendarCheck, CalendarX2, CircleCheck } from 'lucide-react'
import { BookingPageView } from '@/app/b/[business]/[page]/view'
import { GuestCard, StatusHeader } from '@/components/booking/guest-frame'
import { LocalMoment, LocalTime } from '@/components/booking/local-time'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { clientLink, clientLinkIdFromToken, comingUpOn, lastPhone } from '@/lib/booking/client-links'
import { clientLinkPage, manageUrl } from '@/lib/booking/server'
import { leftText } from '@/lib/booking/sessions-left'
import { bookWithClientLink } from './actions'

export const metadata: Metadata = { title: 'Book your sessions', robots: { index: false } }
// Times, and what's left, change with every booking.
export const dynamic = 'force-dynamic'

/** Where someone books the sessions they've agreed with a host, and sees the ones they have (D-137). */
export default async function ClientLinkPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ booked?: string }> }) {
  const [{ token }, { booked }] = await Promise.all([params, searchParams])
  const id = clientLinkIdFromToken(token)
  const link = id && await clientLink(id)
  if (!link) notFound()
  const [comingUp, pub] = await Promise.all([comingUpOn(link.id), clientLinkPage(link)])
  const just = comingUp.find((b) => b.id === booked)
  const open = pub && !link.endedAt && link.left > 0

  return (
    <div className="grid grid-cols-1 gap-6">
      {just && (
        <Alert variant="success" role="status">
          <AlertDescription>
            <p>You’re booked for <span className="font-medium"><LocalMoment at={just.start.toISOString()} zone={just.timezone} /></span>. A confirmation is on its way to you.{open ? ' You can pick your next time below.' : ''}</p>
          </AlertDescription>
        </Alert>
      )}
      {open ? (
        <BookingPageView
          pub={pub}
          client={{ name: link.guestName, left: leftText(link), phone: pub.page.locationType === 'phone' ? await lastPhone(link.id) : undefined, key: String(link.left), action: bookWithClientLink.bind(null, token) }}
        />
      ) : (
        <GuestCard>
          {link.endedAt ? <StatusHeader icon={CalendarX2} title="This link is turned off">{comingUp.length ? `The sessions you’ve booked are still on. To book more, contact ${link.businessName}.` : `To book a time, contact ${link.businessName}.`}</StatusHeader>
            : !link.left ? <StatusHeader icon={CircleCheck} tone="success" title={leftText(link)}>{link.title} with {link.businessName}.{comingUp.length ? ' If you cancel one, you can book it again here.' : ` To book more, contact ${link.businessName}.`}</StatusHeader>
            : <StatusHeader icon={CalendarX2} title="This can’t be booked right now">You still have {leftText(link)}. Contact {link.businessName} to find a time.</StatusHeader>}
        </GuestCard>
      )}
      {comingUp.length > 0 && (
        <section aria-labelledby="coming-up" className={open ? undefined : 'mx-auto w-full max-w-lg'}>
          <h2 id="coming-up" className="mb-3 flex items-center gap-2 font-semibold"><CalendarCheck aria-hidden="true" className="text-muted-foreground size-4" /> Your upcoming sessions</h2>
          <ul className="bg-card divide-y rounded-xl border">
            {comingUp.map((b) => {
              const manage = manageUrl(b.id)
              return (
                <li key={b.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 p-4 text-sm">
                  <LocalTime start={b.start.toISOString()} end={b.end.toISOString()} zone={b.timezone} />
                  {manage && <Button asChild variant="outline" size="sm" className="max-sm:w-full"><Link href={manage} prefetch={false}>Details or change</Link></Button>}
                </li>
              )
            })}
          </ul>
        </section>
      )}
    </div>
  )
}
