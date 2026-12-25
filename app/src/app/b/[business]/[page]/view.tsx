import { CircleHelp, Clock, CreditCard, MapPin, Phone, Users, Video } from 'lucide-react'
import Link from 'next/link'
import { BusinessMark } from '@/components/business-mark'
import { Avatar } from '@/components/ui/avatar'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { businessLogoUrl } from '@/lib/business-logo'
import { availableStartsFor, bookingWindow, groupStarts, paymentAccount, type findPublicPage } from '@/lib/booking/server'
import { lengthOptions, lengthText, priceText } from '@/lib/booking/lengths'
import { bookingPath } from '@/lib/booking/links'
import type { Prefill } from '@/lib/booking/prefill'
import { parseQuestions } from '@/lib/booking/questions'
import { profilePhotoUrl } from '@/lib/profile-photo'
import { formatCents } from '@/lib/booking/policy'
import { bookAction } from './actions'
import { BookingFlow } from './picker'

const where = {
  video_link: { icon: Video, label: 'Video call', sends: 'details' },
  phone: { icon: Phone, label: 'Phone call', sends: null },
  in_person: { icon: MapPin, label: 'In person', sends: 'address' },
  zoom: { icon: Video, label: 'Zoom call', sends: 'link' },
  google_meet: { icon: Video, label: 'Google Meet', sends: 'link' },
}

/** An event type's page, with its open times. `embedded` is for inside someone else's website (D-096). */
export async function BookingPageView({ pub, prefill, paymentCancelled = false, embedded = false }: { pub: NonNullable<Awaited<ReturnType<typeof findPublicPage>>>; prefill: Prefill; paymentCancelled?: boolean; embedded?: boolean }) {
  const options = lengthOptions(pub.page)
  const price = priceText(options)
  const paymentsOff = price !== null && !(await paymentAccount(pub.business.id))
  const { from, to } = bookingWindow(pub.page)
  const group = pub.page.places && !paymentsOff ? await groupStarts(pub.page, from, to, new Date(), { recent: true }) : null
  const found = paymentsOff ? [] : group ? [group] : await availableStartsFor(pub.page, options.map((o) => o.minutes), from, to, new Date(), { recent: true })
  const nothing = found.every((f) => f.starts.length === 0)
  const W = where[pub.page.locationType]
  const personal = pub.business.kind === 'personal'
  const asks = pub.page.needsApproval && !pub.page.places

  // The call's details: always on the left, through every step of booking.
  const info = (
    <>
      <div className="flex items-center gap-2.5">
        {personal
          ? <Avatar name={pub.business.name} src={await profilePhotoUrl(pub.photoPath)} className="size-9 text-sm" />
          : <BusinessMark name={pub.business.name} logoUrl={businessLogoUrl(pub.business.logoPath)} className="size-9 text-sm" />}
        {embedded
          ? <span className="text-muted-foreground text-sm font-medium">{pub.business.name}</span>
          : <Link href={bookingPath(pub.business.slug)} className="text-muted-foreground text-sm font-medium hover:underline">{pub.business.name}</Link>}
      </div>
      <h1 className="text-2xl font-semibold tracking-tight">{pub.page.title}</h1>
      <div className="text-muted-foreground grid gap-2 text-sm">
        <span className="flex items-start gap-2"><Clock className="mt-0.5 size-4 shrink-0" /> {lengthText(options)}{personal ? '' : ` with ${pub.hostName}`}</span>
        {pub.page.places && <span className="flex items-start gap-2"><Users className="mt-0.5 size-4 shrink-0" /> Group event for up to {pub.page.places} guests</span>}
        <span className="flex items-start gap-2"><W.icon className="mt-0.5 size-4 shrink-0" /> {W.label}{W.sends && ` (${W.sends} sent ${asks ? 'once it’s confirmed' : 'when you book'})`}</span>
        {price !== null && (
          <span className="flex items-start gap-2"><CreditCard className="mt-0.5 size-4 shrink-0" /> {price}{options.length > 1 && price.includes('–') ? ' depending on the length' : ''}, paid {asks ? 'once your request is accepted' : 'when you book'}. Full refund if you cancel {pub.page.refundCutoffHours} hours or more before.</span>
        )}
        {asks && <span className="flex items-start gap-2"><CircleHelp className="mt-0.5 size-4 shrink-0" /> You send a request, and {personal || !pub.shared ? pub.hostName : 'the host'} confirms it</span>}
      </div>
      {pub.page.description && <p className="text-sm whitespace-pre-line">{pub.page.description}</p>}
    </>
  )
  const unavailable = paymentsOff
    ? `This can’t be booked online right now. Please contact ${pub.business.name}.`
    : nothing && found.some((f) => f.calendarUnavailable)
      ? 'Times can’t be shown right now. Please try again in a few minutes.'
      : nothing
        ? `There are no open times in the next ${Math.min(pub.page.windowDays, 60)} days. Please check back later.`
        : null

  if (unavailable) {
    return (
      <div className="bg-card text-card-foreground grid overflow-hidden rounded-xl border shadow-xs md:grid-cols-[19rem_1fr]">
        <div className="grid content-start gap-3 border-b p-4 sm:p-6 md:border-r md:border-b-0">{info}</div>
        <div className="p-4 sm:p-6"><p className="text-muted-foreground text-sm">{unavailable}</p></div>
      </div>
    )
  }
  return (
    <BookingFlow
      info={info}
      lengths={options.map((o, i) => ({ minutes: o.minutes, priceLabel: o.priceCents === null ? undefined : formatCents(o.priceCents), starts: found[i].starts.map((s) => s.toISOString()) }))}
      left={group ? Object.fromEntries([...group.left].map(([start, n]) => [new Date(start).toISOString(), n])) : undefined}
      questions={parseQuestions(pub.page.questions)}
      askNotes={pub.page.askNotes}
      askOthers={pub.page.allowOthers && !pub.page.places}
      askPhone={pub.page.locationType === 'phone'}
      asks={asks}
      prefill={prefill}
      notice={paymentCancelled ? <Alert variant="info"><AlertDescription>Payment wasn’t completed, so nothing was booked. You can choose a time again.</AlertDescription></Alert> : undefined}
      action={bookAction.bind(null, pub.business.slug, pub.page.slug, embedded)}
    />
  )
}
