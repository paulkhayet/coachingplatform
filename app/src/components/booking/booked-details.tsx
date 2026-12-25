import { AddToCalendar } from '@/components/booking/add-to-calendar'
import { MeetingDetail } from '@/components/booking/meeting-detail'
import { LocalTime } from '@/components/booking/local-time'
import { Button } from '@/components/ui/button'
import { guestMeetingDetail } from '@/lib/booking/meeting'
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

/** What a guest needs once they're booked: when, where, their calendar, and how to change it. */
export function BookedDetails({ booking, hostName, token, manageUrl, cancelOnly = false, note, embedded = false }: {
  booking: BookedInfo
  hostName: string
  token: string
  manageUrl?: string
  /** A place at a group event (D-102) can be given up but not moved. */
  cancelOnly?: boolean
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
      {manageUrl && <Button asChild variant="outline" className="justify-self-start"><a href={manageUrl} target={embedded ? '_blank' : undefined}>{cancelOnly ? 'Cancel your place' : 'Reschedule or cancel'}</a></Button>}
    </>
  )
}
