import { MapPin, Phone, Video } from 'lucide-react'
import { guestMeetingDetail, isLink } from '@/lib/booking/meeting'
import type { BookingPageInput } from '@/lib/booking/schemas'
import { DetailRow } from './guest-frame'

/** How a guest joins or finds a confirmed booking: a link, the host's own words, or what happens next. */
export function MeetingDetail({ booking, hostName }: { booking: { locationType: BookingPageInput['locationType']; locationDetail: string | null }; hostName: string }) {
  const detail = guestMeetingDetail(booking, hostName)
  if (!detail) return null
  const link = isLink(detail)
  const label = booking.locationType === 'in_person' ? 'Where'
    : booking.locationType === 'phone' ? 'How'
    : link ? (booking.locationType === 'google_meet' ? 'Join with Google Meet' : 'Join with') : 'How to join'
  return (
    <DetailRow icon={booking.locationType === 'in_person' ? MapPin : booking.locationType === 'phone' ? Phone : Video} label={label}>
      {link
        ? <a href={detail} target="_blank" rel="noreferrer" className="text-primary font-medium break-all hover:underline">{detail}</a>
        : <p className="break-words whitespace-pre-line">{detail}</p>}
    </DetailRow>
  )
}
