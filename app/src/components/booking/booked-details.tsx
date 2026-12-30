import { AddToCalendar } from '@/components/booking/add-to-calendar'
import { AfterLinks } from '@/components/booking/after-links'
import { Details } from '@/components/booking/guest-frame'
import { MeetingDetail } from '@/components/booking/meeting-detail'
import { LocalMoment, LocalTime } from '@/components/booking/local-time'
import { Button } from '@/components/ui/button'
import type { AfterLink } from '@/lib/booking/after-booking'
import { changeLabel, guestMeetingDetail, type CancelOnly } from '@/lib/booking/meeting'
import type { BookingPageInput } from '@/lib/booking/schemas'

export interface BookedInfo {
  title: string
  startsAt: Date
  endsAt: Date
  guestTimezone: string | null
  locationType: BookingPageInput['locationType']
  locationDetail: string | null
  guestInvite: 'google' | 'file' | null
}

/** Until when we hold a time for a guest: "Friday, December 26 at 3:00 PM PST" in their own time zone. */
export interface RequestInfo {
  answerBy: Date
  /** What they'll pay if the host accepts. */
  price?: string
}

/** A guest's request that the host hasn't answered yet (D-105). It says so plainly: this isn't a booking. */
export function RequestDetails({ booking, hostName, request, manageUrl, embedded = false }: {
  booking: Pick<BookedInfo, 'startsAt' | 'endsAt' | 'guestTimezone'>
  hostName: string
  request: RequestInfo
  manageUrl?: string
  embedded?: boolean
}) {
  return (
    <>
      <Details><LocalTime start={booking.startsAt.toISOString()} end={booking.endsAt.toISOString()} zone={booking.guestTimezone} /></Details>
      <div className="grid gap-2 text-center text-pretty">
        <p>This isn’t booked yet. We’re holding the time until <span className="font-medium"><LocalMoment at={request.answerBy.toISOString()} zone={booking.guestTimezone} /></span>, and we’ll email you when {hostName} answers.</p>
        {request.price && <p className="text-muted-foreground">You haven’t been charged. If {hostName} accepts, we’ll send you a link to pay {request.price}.</p>}
      </div>
      {manageUrl && <Button asChild variant="outline" className="justify-self-center"><a href={manageUrl} target={embedded ? '_blank' : undefined}>Take back this request</a></Button>}
    </>
  )
}

/** What a guest needs once they're booked: when, where, their calendar, and how to change it. */
export function BookedDetails({ booking, hostName, token, manageUrl, cancelOnly, note, links = [], embedded = false }: {
  booking: BookedInfo
  /** The host's own (D-162). */
  links?: AfterLink[]
  hostName: string
  token: string
  manageUrl?: string
  /** Set when they can cancel but not move it. */
  cancelOnly?: CancelOnly
  /** A row under the time, e.g. what they paid. */
  note?: React.ReactNode
  /** Inside someone else's website (D-096), where our other pages won't open. Links use a new tab instead. */
  embedded?: boolean
}) {
  return (
    <>
      <Details>
        <LocalTime start={booking.startsAt.toISOString()} end={booking.endsAt.toISOString()} zone={booking.guestTimezone} />
        {note}
        <MeetingDetail booking={booking} hostName={hostName} />
        <AddToCalendar booking={booking} hostName={hostName} location={guestMeetingDetail(booking, hostName)} fileUrl={`/m/${token}/calendar.ics`} newTab={embedded} />
      </Details>
      <AfterLinks links={links} />
      {manageUrl && <Button asChild variant="outline" className="justify-self-center"><a href={manageUrl} target={embedded ? '_blank' : undefined}>{changeLabel(cancelOnly)}</a></Button>}
    </>
  )
}
