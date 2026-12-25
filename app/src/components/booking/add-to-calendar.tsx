import { CalendarPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { googleCalendarLink, outlookCalendarLink } from '@/lib/booking/calendar-file'
import { DetailRow } from './guest-frame'

/** Ways for a guest to put a booking on their own calendar (D-087), or that Google has already invited them. */
export function AddToCalendar({ booking, hostName, location, fileUrl, newTab = false }: { booking: { title: string; startsAt: Date; endsAt: Date; guestInvite: 'google' | 'file' | null }; hostName: string; location: string | null; fileUrl: string; newTab?: boolean }) {
  if (booking.guestInvite === 'google') return <DetailRow icon={CalendarPlus}><p className="text-muted-foreground">You’ll also get an invitation from Google Calendar.</p></DetailRow>
  const entry = { start: booking.startsAt, end: booking.endsAt, summary: `${booking.title} with ${hostName}`, location }
  return (
    <DetailRow icon={CalendarPlus} label="Add to calendar">
      <div className="mt-1.5 flex flex-wrap gap-1.5 [&>a]:px-2.5 sm:[&>a]:px-3">
        <Button asChild variant="outline" size="sm"><a href={googleCalendarLink(entry)} target="_blank" rel="noreferrer">Google</a></Button>
        <Button asChild variant="outline" size="sm"><a href={outlookCalendarLink(entry)} target="_blank" rel="noreferrer">Outlook</a></Button>
        <Button asChild variant="outline" size="sm"><a href={fileUrl} target={newTab ? '_blank' : undefined}>Apple or other</a></Button>
      </div>
    </DetailRow>
  )
}
