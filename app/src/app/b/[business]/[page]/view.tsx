import { Suspense } from 'react'
import { CalendarClock, CalendarX2, CircleHelp, Clock, CreditCard, MapPin, Phone, Users, Video } from 'lucide-react'
import Link from 'next/link'
import { BusinessMark } from '@/components/business-mark'
import { Avatar } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Bar } from '@/components/ui/loading'
import { CountVisit } from '@/components/booking/count-visit'
import { GuestFrame } from '@/components/booking/guest-frame'
import { SlotsLoading } from '@/components/booking/time-grid'
import { businessLogoUrl } from '@/lib/business-logo'
import { availableStartsFor, bookingWindow, groupStarts, paymentAccount, type findPublicPage } from '@/lib/booking/server'
import { lengthOptions, lengthText, priceText } from '@/lib/booking/lengths'
import { bookingPath } from '@/lib/booking/links'
import type { Prefill } from '@/lib/booking/prefill'
import { parseQuestions } from '@/lib/booking/questions'
import { profilePhotoUrl } from '@/lib/profile-photo'
import { hostSendsLink } from '@/lib/booking/meeting'
import { formatCents } from '@/lib/booking/policy'
import { MAX_LOOKAHEAD_DAYS } from '@/lib/booking/when'
import { bookAction } from './actions'
import { BookingFlow } from './picker'

const where = {
  video_link: { icon: Video, label: 'Video call', sends: 'details' },
  phone: { icon: Phone, label: 'Phone call', sends: null },
  in_person: { icon: MapPin, label: 'In person', sends: 'address' },
  zoom: { icon: Video, label: 'Zoom call', sends: 'link' },
  google_meet: { icon: Video, label: 'Google Meet', sends: 'link' },
}

function Fact({ icon: Icon, children }: { icon: React.ComponentType<{ className?: string }>; children: React.ReactNode }) {
  return <span className="flex items-start gap-2.5"><Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" /> <span className="min-w-0">{children}</span></span>
}

/** Someone booking with a client link (D-137): we know who they are, and they may be back for the next session. */
export interface ClientView {
  name: string
  /** What's left on their link. */
  left: string
  /** The last day they can book, if there is one. */
  lastDay: string | null
  /** The number they gave last time. */
  phone?: string
  /** Changes with each session they book, so the page starts again for the next one. */
  key: string
  action: React.ComponentProps<typeof BookingFlow>['action']
}

type View = { pub: NonNullable<Awaited<ReturnType<typeof findPublicPage>>>; prefill?: Prefill; paymentCancelled?: boolean; embedded?: boolean; client?: ClientView }

/** An event type's page. `embedded` is for inside someone else's website (D-096). */
export async function BookingPageView({ pub, prefill = { name: '', email: '' }, paymentCancelled = false, embedded = false, client }: View) {
  const options = lengthOptions(pub.page)
  const price = priceText(options)
  const paymentsOff = price !== null && !(await paymentAccount(pub.business.id))
  const W = where[pub.page.locationType]
  const personal = pub.business.kind === 'personal'
  const asks = pub.page.needsApproval && !pub.page.places

  // On the left through every step of booking.
  const info = (
    <div className="grid grid-cols-1 gap-3">
      <div className="flex items-center gap-2.5">
        {personal
          ? <Avatar name={pub.business.name} src={await profilePhotoUrl(pub.photoPath)} className="size-9 text-sm" />
          : <BusinessMark name={pub.business.name} logoUrl={businessLogoUrl(pub.business.logoPath)} className="size-9 text-sm" />}
        {embedded
          ? <span className="text-muted-foreground min-w-0 text-sm font-medium break-words">{pub.business.name}</span>
          : <Link href={bookingPath(pub.business.slug)} className="text-muted-foreground hover:text-foreground min-w-0 text-sm font-medium break-words hover:underline">{pub.business.name}</Link>}
      </div>
      <h1 className="text-2xl leading-tight font-semibold tracking-tight text-balance break-words">{pub.page.title}</h1>
      {client && <Badge variant="accent" className="justify-self-start">{client.left}</Badge>}
    </div>
  )
  const details = (
    <>
      <div className="text-muted-foreground grid gap-2 text-sm">
        <Fact icon={Clock}>{lengthText(options)}{personal ? '' : ` with ${pub.hostName}`}</Fact>
        {pub.page.places && <Fact icon={Users}>Group event for up to {pub.page.places} guests</Fact>}
        <Fact icon={W.icon}>{W.label}{hostSendsLink(pub.page) ? ' (link emailed before you meet)' : W.sends && ` (${W.sends} sent ${asks ? 'once it’s confirmed' : 'when you book'})`}</Fact>
        {price !== null && <Fact icon={CreditCard}>{price}{options.length > 1 && price.includes('–') ? ' depending on the length' : ''}, paid {asks ? 'once your request is accepted' : 'when you book'}. Full refund if you cancel {pub.page.refundCutoffHours} hours or more before.</Fact>}
        {client?.lastDay && <Fact icon={CalendarClock}>Book times up to {client.lastDay}</Fact>}
        {asks && <Fact icon={CircleHelp}>You send a request, and {personal || !pub.shared ? pub.hostName : 'the host'} confirms it</Fact>}
      </div>
      {pub.page.description && <p className="text-sm break-words whitespace-pre-line">{pub.page.description}</p>}
    </>
  )
  // Checking calendars can take a moment, so the rest of the page doesn't wait for it.
  return (
    <>
    {/* Client links are for one person, so there's nothing to learn from counting them. */}
    {!client && <CountVisit business={pub.business.slug} page={pub.page.slug} />}
    <Suspense fallback={
      <GuestFrame boxed={embedded} side={<>{info}{details}</>}>
        <div className="grid grid-cols-1 gap-5">
          <h2 className="text-lg font-semibold tracking-tight">Select a date & time</h2>
          {options.length > 1 && <div aria-hidden="true" className="grid animate-pulse gap-2"><Bar className="w-40" /><Bar className="h-11 w-72 rounded-md" /></div>}
          <SlotsLoading />
        </div>
      </GuestFrame>
    }>
      <Times {...{ pub, prefill, paymentCancelled, embedded, client, paymentsOff, asks, info, details }} />
    </Suspense>
    </>
  )
}

/** The same page once its open times are known. */
async function Times({ pub, prefill = { name: '', email: '' }, paymentCancelled, embedded = false, client, paymentsOff, asks, info, details }: View & { paymentsOff: boolean; asks: boolean; info: React.ReactNode; details: React.ReactNode }) {
  const options = lengthOptions(pub.page)
  const { from, to } = bookingWindow(pub.page)
  const group = pub.page.places && !paymentsOff ? await groupStarts(pub.page, from, to, new Date(), { recent: true }) : null
  const found = paymentsOff ? [] : group ? [group] : await availableStartsFor(pub.page, options.map((o) => o.minutes), from, to, new Date(), { recent: true })
  const nothing = found.every((f) => f.starts.length === 0)
  const unavailable = paymentsOff
    ? `This can’t be booked online right now. Please contact ${pub.business.name}.`
    : nothing && found.some((f) => f.calendarUnavailable)
      ? 'Times can’t be shown right now. Please try again in a few minutes.'
      : nothing
        ? client?.lastDay && to.getTime() + 1 === pub.page.bookableUntil?.getTime()
          ? `There are no open times left up to ${client.lastDay}. Please contact ${pub.business.name}.`
          : `There are no open times in the next ${Math.min(pub.page.windowDays, MAX_LOOKAHEAD_DAYS)} days. Please check back later.`
        : null

  if (unavailable) {
    return (
      <GuestFrame boxed={embedded} side={<>{info}{details}</>}>
        <div className="text-muted-foreground grid h-full min-h-40 content-center justify-items-center gap-3 text-center text-sm">
          <CalendarX2 aria-hidden="true" className="size-6 opacity-70" />
          <p className="max-w-xs text-balance">{unavailable}</p>
        </div>
      </GuestFrame>
    )
  }
  return (
    <BookingFlow
      key={client?.key}
      client={client && { name: client.name, phone: client.phone }}
      info={info}
      details={details}
      embedded={embedded}
      visit={client ? undefined : { business: pub.business.slug, page: pub.page.slug }}
      lengths={options.map((o, i) => ({ minutes: o.minutes, priceLabel: o.priceCents === null ? undefined : formatCents(o.priceCents), starts: found[i].starts.map((s) => s.toISOString()) }))}
      left={group ? Object.fromEntries([...group.left].map(([start, n]) => [new Date(start).toISOString(), n])) : undefined}
      questions={parseQuestions(pub.page.questions)}
      askNotes={pub.page.askNotes}
      askOthers={pub.page.allowOthers && !pub.page.places}
      askPhone={pub.page.locationType === 'phone'}
      asks={asks}
      prefill={prefill}
      notice={paymentCancelled ? <Alert variant="info"><AlertDescription>Payment wasn’t completed, so nothing was booked. You can choose a time again.</AlertDescription></Alert> : undefined}
      action={client?.action ?? bookAction.bind(null, pub.business.slug, pub.page.slug, embedded)}
    />
  )
}
