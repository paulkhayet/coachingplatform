import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { CalendarCheck, CalendarX2, CircleCheck, Loader } from 'lucide-react'
import { BookingPageView, wantedTime } from '@/app/b/[business]/[page]/view'
import { GuestCard, StatusHeader } from '@/components/booking/guest-frame'
import { LocalMoment, LocalTime } from '@/components/booking/local-time'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { StatusBadge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { clientLink, clientLinkIdFromToken, comingUpOn, isOver, lastDayOf, lastPhone, type ClientLink } from '@/lib/booking/client-links'
import { mayCall } from '@/lib/booking/hosting'
import { clientLinkPage, manageUrl, releaseHold, syncCheckout, type PublicPage } from '@/lib/booking/server'
import { leftText } from '@/lib/booking/sessions-left'
import { KEEPS_FAILING, report } from '@/lib/report'
import { bookOneOff } from '@/app/b/[business]/[page]/actions'
import { bookWithClientLink } from './actions'

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const id = clientLinkIdFromToken((await params).token)
  const link = id ? await clientLink(id) : null
  return { title: link?.oneOff ? `${link.title} · ${link.businessName}` : 'Book your sessions', robots: { index: false } }
}
// Times, and what's left, change with every booking.
export const dynamic = 'force-dynamic'

const isId = (id?: string): id is string => Boolean(id && /^[0-9a-f-]{36}$/.test(id))

/** Where someone books the sessions they've agreed with a host, and sees the ones they have (D-137). */
export default async function ClientLinkPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ booked?: string; session_id?: string; payment?: string; hold?: string; at?: string; length?: string; bought?: string }> }) {
  const [{ token }, { at, length, booked, session_id, payment, hold, bought }] = await Promise.all([params, searchParams])
  const id = clientLinkIdFromToken(token)
  if (!id) notFound()
  // Back from Stripe (D-138): confirm the payment now if the webhook hasn't arrived yet, or free the time they didn't pay for.
  if (isId(booked) && session_id && /^cs_[A-Za-z0-9_]+$/.test(session_id)) {
    try {
      await syncCheckout(booked, session_id)
    } catch (error) {
      report('Checking the Checkout session failed', error, KEEPS_FAILING)
    }
  }
  const unpaid = payment === 'cancelled'
  if (unpaid && isId(hold)) await releaseHold(hold)

  const link = await clientLink(id)
  if (!link) notFound()
  const [all, pub] = await Promise.all([comingUpOn(link.id), clientLinkPage(link)])
  if (link.oneOff) return <OneOff {...{ link, pub, token, unpaid }} wanted={wantedTime({ at, length })} booked={all[0]?.status} />
  const paying = all.filter((b) => b.status === 'pending_payment' && !b.needsApproval)
  if (session_id && paying.some((b) => b.id === booked)) {
    return (
      <GuestCard>
        {/* Check again shortly; payment confirmation usually takes a few seconds. */}
        <meta httpEquiv="refresh" content="3" />
        <StatusHeader icon={Loader} spin tone="waiting" title="Confirming your payment…">This page updates by itself in a moment.</StatusHeader>
      </GuestCard>
    )
  }
  const comingUp = all.filter((b) => !paying.includes(b))
  const just = comingUp.find((b) => b.id === booked)
  const over = isOver(link)
  const open = pub && !link.endedAt && !over && link.left !== 0
  const contact = comingUp.length ? `The sessions you’ve booked are still on. To book more, contact ${link.businessName}.` : `To book a time, contact ${link.businessName}.`

  return (
    <div className="grid grid-cols-1 gap-6">
      {bought && !just && open && link.used === 0 && (
        <Alert variant="success" role="status"><AlertDescription><p>Thanks for your payment. Pick your first time below. We’ve emailed you this link, so you can come back to it whenever you like.</p></AlertDescription></Alert>
      )}
      {just && (
        <Alert variant="success" role="status">
          <AlertDescription>
            {just.status === 'confirmed'
              ? <p>You’re booked for <span className="font-medium"><LocalMoment at={just.start.toISOString()} zone={just.timezone} /></span>. A confirmation is on its way to you.{open ? ' You can pick your next time below.' : ''}</p>
              : <p>You’ve asked for <span className="font-medium"><LocalMoment at={just.start.toISOString()} zone={just.timezone} /></span>. We’ll email you when {link.businessName} answers.{open ? ' You can pick your next time below.' : ''}</p>}
          </AlertDescription>
        </Alert>
      )}
      {paying.map((b) => (
        <Alert key={b.id} variant="info">
          <AlertDescription><p>We’re holding <span className="font-medium"><LocalMoment at={b.start.toISOString()} zone={b.timezone} /></span> while you pay. If you closed that page, the time is free again after <LocalMoment at={b.holdExpiresAt!.toISOString()} zone={b.timezone} />.</p></AlertDescription>
        </Alert>
      ))}
      {open ? (
        <BookingPageView
          pub={pub}
          paymentCancelled={unpaid}
          client={{ name: link.guestName, left: leftText(link), lastDay: lastDayOf(link), phone: mayCall(pub.page, pub.hosts) ? await lastPhone(link.id) : undefined, key: String(link.used), action: bookWithClientLink.bind(null, token) }}
        />
      ) : (
        <GuestCard>
          {link.endedAt ? <StatusHeader icon={CalendarX2} title="This link is turned off">{contact}</StatusHeader>
            : link.left === 0 ? <StatusHeader icon={CircleCheck} tone="success" title={leftText(link)}>{link.title} with {link.businessName}.{comingUp.length && !over ? ' If you cancel one, you can book it again here.' : ` To book more, contact ${link.businessName}.`}</StatusHeader>
            : over ? <StatusHeader icon={CalendarX2} title="This link has ended">Its last day was {lastDayOf(link)}. {contact}</StatusHeader>
            : <StatusHeader icon={CalendarX2} title="This can’t be booked right now">{link.left === null ? '' : `You still have ${leftText(link)}. `}Contact {link.businessName} to find a time.</StatusHeader>}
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
                  <div className="grid justify-items-start gap-1.5">
                    <LocalTime start={b.start.toISOString()} end={b.end.toISOString()} zone={b.timezone} />
                    {b.status !== 'confirmed' && <StatusBadge tone="warning">{b.status === 'requested' ? 'Waiting for an answer' : 'Accepted. Pay to confirm it'}</StatusBadge>}
                  </div>
                  {manage && <Button asChild variant="outline" size="sm" className="max-sm:w-full"><Link href={manage} prefetch={false}>{b.status === 'pending_payment' ? 'Pay or cancel' : 'Details or change'}</Link></Button>}
                </li>
              )
            })}
          </ul>
        </section>
      )}
    </div>
  )
}

/** A single meeting, for whoever has the link (D-167). They get the same confirmation page as anyone who books, and nobody sees who took it. */
function OneOff({ link, pub, token, unpaid, booked, wanted }: { link: ClientLink; pub: PublicPage | null; token: string; unpaid: boolean; booked?: string; wanted?: ReturnType<typeof wantedTime> }) {
  if (pub && !link.endedAt && !isOver(link) && link.left !== 0) {
    return <BookingPageView pub={pub} paymentCancelled={unpaid} wanted={wanted} client={{ lastDay: null, key: String(link.used), action: bookOneOff.bind(null, token) }} />
  }
  const contact = `Contact ${link.businessName} to find a time.`
  return (
    <GuestCard>
      {link.left === 0
        // Someone who's paying may not finish, and then it opens again.
        ? booked === 'pending_payment' ? <StatusHeader icon={Loader} tone="waiting" title="Someone is booking this">If they don’t finish, it can be booked again in about half an hour. If that’s you, go back to the payment page to finish.</StatusHeader>
          : <StatusHeader icon={CircleCheck} tone="success" title="This meeting is booked">If you booked it, the email we sent you has the details, and a link to move or cancel it. If you didn’t, contact {link.businessName}.</StatusHeader>
        : link.endedAt ? <StatusHeader icon={CalendarX2} title="This link is turned off">{contact}</StatusHeader>
        : <StatusHeader icon={CalendarX2} title="This can’t be booked right now">{contact}</StatusHeader>}
    </GuestCard>
  )
}
