import { AddToCalendar } from '@/components/booking/add-to-calendar'
import { MeetingDetail } from '@/components/booking/meeting-detail'
import { LocalMoment, LocalTime } from '@/components/booking/local-time'
import { Button } from '@/components/ui/button'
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
      <LocalTime start={booking.startsAt.toISOString()} end={booking.endsAt.toISOString()} zone={booking.guestTimezone} />
      <p>This isn’t booked yet. We’re holding the time until <LocalMoment at={request.answerBy.toISOString()} zone={booking.guestTimezone} />, and we’ll email you when {hostName} answers.</p>
      {request.price && <p className="text-muted-foreground">You haven’t been charged. If {hostName} accepts, we’ll send you a link to pay {request.price}.</p>}
      {manageUrl && <Button asChild variant="outline" className="justify-self-start"><a href={manageUrl} target={embedded ? '_blank' : undefined}>Take back this request</a></Button>}
    </>
  )
}

/** What a guest needs once they're booked: when, where, their calendar, and how to change it. */
export function BookedDetails({ booking, hostName, token, manageUrl, cancelOnly, note, embedded = false }: {
  booking: BookedInfo
  hostName: string
  token: string
  manageUrl?: string
  /** Set when they can cancel but not move it. */
  cancelOnly?: CancelOnly
  /** Shown under the time, e.g. what they paid. */
  note?: React.ReactNode
  /** Inside someone else's website (D-096), where our other pages won't open. Links use a new tab instead. */
  embedded?: boolean
}) {
  return (
    <>
      <LocalTime start={booking.startsAt.toISOString()} end={booking.endsAt.toISOString()} zone={booking.guestTimezone} />
      {note}
      <MeetingDetail booking={booking} hostName={hostName} />
      <AddToCalendar booking={booking} hostName={hostName} location={guestMeetingDetail(booking, hostName)} fileUrl={`/m/${token}/calendar.ics`} newTab={embedded} />
      {manageUrl && <Button asChild variant="outline" className="justify-self-start"><a href={manageUrl} target={embedded ? '_blank' : undefined}>{changeLabel(cancelOnly)}</a></Button>}
    </>
  )
}
