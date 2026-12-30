import { Suspense } from 'react'
import { CalendarClock, CalendarX2, CircleHelp, Clock, CreditCard, MapPin, Phone, Users, Video } from 'lucide-react'
import Link from 'next/link'
import { BusinessMark } from '@/components/business-mark'
import { Avatar } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Bar } from '@/components/ui/loading'
import { CountVisit } from '@/components/booking/count-visit'
import { Measure } from '@/components/booking/measure'
import { GuestFrame } from '@/components/booking/guest-frame'
import { CancelPolicy } from '@/components/booking/cancel-policy'
import { SlotsLoading } from '@/components/booking/time-grid'
import { businessLogoUrl } from '@/lib/business-logo'
import { availableStartsFor, bookingWindow, groupStarts, paymentAccount, type Host, type HostSlots, type PublicPage } from '@/lib/booking/server'
import { mayCall, personFrom, personKey, placeOf } from '@/lib/booking/hosting'
import { timeFrom } from '@/lib/booking/email-times'
import { takesCodes } from '@/lib/booking/discount-codes'
import { lengthOptions, lengthText, priceText } from '@/lib/booking/lengths'
import { bookingPath } from '@/lib/booking/links'
import { only, type Prefill } from '@/lib/booking/prefill'
import { parseQuestions } from '@/lib/booking/questions'
import type { Carried } from '@/lib/booking/routing-forms'
import { profilePhotoUrl } from '@/lib/profile-photo'
import { hostSendsLink } from '@/lib/booking/meeting'
import { MAX_LOOKAHEAD_DAYS } from '@/lib/booking/when'
import { bookAction, checkCode } from './actions'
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

/** Someone booking with a client link (D-137): we know who they are, and they may be back for the next session. Or with a one-off (D-167), which anyone can book. */
export interface ClientView {
  /** Nobody in particular for a one-off, so they're asked. */
  name?: string
  /** What's left on their link. */
  left?: string
  /** The last day they can book, if there is one. */
  lastDay: string | null
  /** The number they gave last time. */
  phone?: string
  /** Changes with each session they book, so the page starts again for the next one. */
  key: string
  action: React.ComponentProps<typeof BookingFlow>['action']
}

/** The time a link like ?at=2027-01-12T09:30Z&length=30 asks for (D-168). */
export function wantedTime(query: Record<string, string | string[] | undefined>) {
  const start = timeFrom(only(query.at))
  return start ? { start, minutes: Number(only(query.length)) || undefined } : undefined
}

/** Who a link like ?with=ana-lopez asks for, where guests can choose who they meet (D-150). */
export const chosenPerson = (pub: PublicPage, query: Record<string, string | string[] | undefined>) => (pub.page.guestPicks ? personFrom(only(query.with), pub.hosts) : undefined)

type View = { pub: PublicPage; prefill?: Prefill; paymentCancelled?: boolean; embedded?: boolean; client?: ClientView; person?: Host; /** The time their link asked for (D-168). */ wanted?: { start: string; minutes?: number }; /** What they've already told us on a form (D-165). */ carried?: Carried | null }

/** An event type's page. `embedded` is for inside someone else's website (D-096). */
export async function BookingPageView({ pub, prefill = { name: '', email: '' }, paymentCancelled = false, embedded = false, client, person: asked, wanted, carried }: View) {
  // A form can say who they meet, whether or not guests can choose.
  const person = carried?.host ?? asked
  const options = lengthOptions(pub.page)
  const price = priceText(options)
  const paymentsOff = price !== null && !(await paymentAccount(pub.business.id))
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
      {client?.left && <Badge variant="accent" className="justify-self-start">{client.left}</Badge>}
    </div>
  )
  const description = <>
    {pub.page.description && <p className="text-sm break-words whitespace-pre-line">{pub.page.description}</p>}
    {pub.page.cancelPolicy && <CancelPolicy>{pub.page.cancelPolicy}</CancelPolicy>}
  </>
  /** What there is to know, which can depend on who they meet (D-150). */
  const facts = (who?: Host) => {
    const places = (who ? [who] : pub.hosts).map((h) => placeOf(pub.page, h))
    const place = places[0] ?? placeOf(pub.page)
    const W = where[place.locationType]
    const sent = asks ? 'once it’s confirmed' : 'when you book'
    return (
      <div className="text-muted-foreground grid gap-2 text-sm">
        <Fact icon={Clock}>{lengthText(options)}{personal ? '' : ` with ${who?.name ?? pub.hostName}`}</Fact>
        {pub.page.places && <Fact icon={Users}>Group event for up to {pub.page.places} guests</Fact>}
        {places.some((p) => p.locationType !== place.locationType)
          ? <Fact icon={MapPin}>Where depends on who you meet (sent {sent})</Fact>
          : <Fact icon={W.icon}>{W.label}{hostSendsLink(place) ? ' (link emailed before you meet)' : W.sends && ` (${W.sends} sent ${sent})`}</Fact>}
        {price !== null && <Fact icon={CreditCard}>{price}{options.length > 1 && price.includes('–') ? ' depending on the length' : ''}, paid {asks ? 'once your request is accepted' : 'when you book'}. Full refund if you cancel {pub.page.refundCutoffHours} hours or more before.</Fact>}
        {client?.lastDay && <Fact icon={CalendarClock}>Book times up to {client.lastDay}</Fact>}
        {asks && <Fact icon={CircleHelp}>You send a request, and {personal || !pub.shared ? pub.hostName : who?.name ?? 'the host'} confirms it</Fact>}
      </div>
    )
  }
  // Checking calendars can take a moment, so the rest of the page doesn't wait for it.
  return (
    <>
    {/* Client links are for one person, so there's nothing to learn from counting them. */}
    {!client && <CountVisit business={pub.business.slug} page={pub.page.slug} />}
    {!client && <Measure business={pub.business} path={bookingPath(pub.business.slug, pub.page.slug)} title={pub.page.title} />}
    <Suspense fallback={
      <GuestFrame boxed={embedded} side={<>{info}{facts(person)}{description}</>}>
        <div className="grid grid-cols-1 gap-5">
          <h2 className="text-lg font-semibold tracking-tight">Select a date & time</h2>
          {pub.page.guestPicks && !carried?.host && pub.hosts.length > 1 && <div aria-hidden="true" className="grid animate-pulse gap-2"><Bar className="w-48" /><Bar className="h-11 w-full rounded-md" /></div>}
          {options.length > 1 && <div aria-hidden="true" className="grid animate-pulse gap-2"><Bar className="w-40" /><Bar className="h-11 w-72 rounded-md" /></div>}
          <SlotsLoading />
        </div>
      </GuestFrame>
    }>
      <Times {...{ pub, prefill, paymentCancelled, embedded, client, person, wanted, carried, paymentsOff, asks, info, facts, description }} />
    </Suspense>
    </>
  )
}

/** The same page once its open times are known. */
async function Times({ pub, prefill = { name: '', email: '' }, paymentCancelled, embedded = false, client, person, wanted, carried, paymentsOff, asks, info, facts, description }: View & { paymentsOff: boolean; asks: boolean; info: React.ReactNode; facts: (who?: Host) => React.ReactNode; description: React.ReactNode }) {
  const options = lengthOptions(pub.page)
  const { from, to } = bookingWindow(pub.page)
  const group = pub.page.places && !paymentsOff ? await groupStarts(pub.page, from, to, new Date(), { recent: true }) : null
  const found = paymentsOff ? [] : group ? [group] : await availableStartsFor(pub.page, options.map((o) => o.minutes), from, to, new Date(), { recent: true, hosts: carried?.host && [carried.host.id] })
  const nothing = found.every((f) => f.starts.length === 0)
  const unavailable = paymentsOff
    ? `This can’t be booked online right now. Please contact ${pub.business.name}.`
    : nothing && found.some((f) => f.calendarUnavailable)
      ? 'Times can’t be shown right now. Please try again in a few minutes.'
      : nothing
        ? pub.page.openTimes ? `None of the times offered are open any more. Please contact ${pub.business.name} for another.`
        : client?.lastDay && to.getTime() + 1 === pub.page.bookableUntil?.getTime()
          ? `There are no open times left up to ${client.lastDay}. Please contact ${pub.business.name}.`
          : `There are no open times in the next ${Math.min(pub.page.windowDays, MAX_LOOKAHEAD_DAYS)} days. Please check back later.`
        : null

  if (unavailable) {
    return (
      <GuestFrame boxed={embedded} side={<>{info}{facts(person)}{description}</>}>
        <div className="text-muted-foreground grid h-full min-h-40 content-center justify-items-center gap-3 text-center text-sm">
          <CalendarX2 aria-hidden="true" className="size-6 opacity-70" />
          <p className="max-w-xs text-balance">{unavailable}</p>
        </div>
      </GuestFrame>
    )
  }
  // With one person there's nothing to choose.
  const choosing = pub.page.guestPicks && !carried?.host && pub.hosts.length > 1
  const people = choosing ? await Promise.all(pub.hosts.map(async (h) => ({ key: personKey(h, pub.hosts), name: h.name, photo: await profilePhotoUrl(h.photoPath), facts: facts(h), askPhone: mayCall(pub.page, [h]) }))) : undefined
  const meets = carried?.host ? [carried.host] : pub.hosts
  const calls = mayCall(pub.page, meets)
  return (
    <BookingFlow
      key={client?.key}
      client={client?.name ? { name: client.name, phone: client.phone } : undefined}
      info={info}
      facts={facts(carried?.host)}
      description={description}
      policy={pub.page.cancelPolicy ?? undefined}
      people={people}
      person={choosing && person ? personKey(person, pub.hosts) : undefined}
      wanted={wanted}
      embedded={embedded}
      visit={client ? undefined : { business: pub.business.slug, page: pub.page.slug }}
      lengths={options.map((o, i) => ({ minutes: o.minutes, priceCents: o.priceCents ?? undefined, starts: found[i].starts.map((s) => s.toISOString()), free: choosing && !group ? freeWith(found[i] as HostSlots, pub.hosts) : undefined }))}
      left={group ? Object.fromEntries([...group.left].map(([start, n]) => [new Date(start).toISOString(), n])) : undefined}
      questions={parseQuestions(pub.page.questions)}
      askNotes={pub.page.askNotes}
      askOthers={pub.page.allowOthers && !pub.page.places}
      askPhone={calls && (meets.every((h) => mayCall(pub.page, [h])) ? 'yes' : 'maybe')}
      asks={asks}
      prefill={{ name: prefill.name || carried?.name || '', email: prefill.email || carried?.email || '' }}
      carried={carried?.token}
      notice={paymentCancelled ? <Alert variant="info"><AlertDescription>Payment wasn’t completed, so nothing was booked. You can choose a time again.</AlertDescription></Alert> : undefined}
      checkCode={options.some((o) => o.priceCents !== null) && (await takesCodes(pub.business.id)) ? checkCode.bind(null, pub.business.id) : undefined}
      action={client?.action ?? bookAction.bind(null, pub.business.slug, pub.page.slug, embedded)}
    />
  )
}

/** Who can take each of the start times: for each person, a 1 where they can and a 0 where they can't. */
function freeWith({ starts, teams }: HostSlots, hosts: Host[]) {
  return hosts.map((h) => {
    const theirs = new Set(teams.filter((t) => t.hosts.includes(h.id)).flatMap((t) => t.starts.map(Number)))
    return starts.map((s) => (theirs.has(s.getTime()) ? '1' : '0')).join('')
  })
}
