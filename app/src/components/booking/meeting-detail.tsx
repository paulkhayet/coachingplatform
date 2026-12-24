import { guestMeetingDetail, isLink } from '@/lib/booking/meeting'
import type { BookingPageInput } from '@/lib/booking/schemas'

/** How a guest joins or finds a confirmed booking: a link, the host's own words, or what happens next. */
export function MeetingDetail({ booking, hostName }: { booking: { locationType: BookingPageInput['locationType']; locationDetail: string | null }; hostName: string }) {
  const detail = guestMeetingDetail(booking, hostName)
  if (!detail) return null
  const link = isLink(detail)
  const label = booking.locationType === 'in_person' ? 'Where'
    : booking.locationType === 'phone' ? 'How'
    : link ? (booking.locationType === 'google_meet' ? 'Join with Google Meet' : 'Join with') : 'How to join'
  return (
    <div>
      <p className="text-muted-foreground text-xs">{label}</p>
      {link
        ? <a href={detail} target="_blank" rel="noreferrer" className="text-primary break-all hover:underline">{detail}</a>
        : <p className="break-words whitespace-pre-line">{detail}</p>}
    </div>
  )
}
