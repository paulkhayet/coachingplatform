import type { BookingPageInput } from './schemas'
import { plainTime } from './when'

// How a booking's meeting details read to people (D-078). Zoom and Google Meet bookings get their own link;
// when one couldn't be made, guests and hosts are told what happens instead of seeing nothing.

/**
 * What the ready-made 30-minute meeting says until its owner connects Google Calendar. The database writes
 * it too (create_personal_account), and a test keeps the two the same.
 */
export const READY_MADE_NOTE = 'I’ll email you the meeting link before we meet.'

/** The host has to send the link themselves, and may not know it: they left it blank, or never wrote that note. */
export const hostSendsLink = (b: { locationType: string; locationDetail: string | null }) => b.locationType === 'video_link' && (!b.locationDetail || b.locationDetail === READY_MADE_NOTE)

export const NO_MEET_LINK = {
  notConnected: 'No Google Meet link, because Google Calendar isn’t connected. Send the guest a link yourself.',
  failed: 'Google couldn’t create a Meet link. Send the guest a link yourself.',
  // The booking isn't on their calendar yet, so the link may still come (D-092).
  waiting: 'Google couldn’t create a Meet link yet. We’ll keep trying and email it to the guest, or you can send one yourself.',
}

/** The same for Zoom (D-109). */
export const NO_ZOOM_LINK = {
  notConnected: 'No Zoom link, because Zoom isn’t connected. Send the guest a link yourself.',
  waiting: 'Zoom couldn’t create a link yet. We’ll keep trying and email it to the guest, or you can send one yourself.',
  reconnect: 'No Zoom link yet, because Zoom needs reconnecting in Settings → Integrations. Once it is, we’ll create the link and email it to the guest.',
}

type LocationType = BookingPageInput['locationType']

/** What a guest can only cancel, not move: a place at a group event (D-102), or a booking whose host said yes to that time (D-105). */
export type CancelOnly = 'place' | 'booking'
export const cancelOnlyFor = (b: { sessionId: string | null; needsApproval: boolean }): CancelOnly | undefined => (b.sessionId ? 'place' : b.needsApproval ? 'booking' : undefined)
/** The button that opens a guest's own page for their booking. */
export const changeLabel = (only: CancelOnly | undefined) => (only === 'place' ? 'Cancel your place' : only ? 'Cancel this booking' : 'Reschedule or cancel')

/** These get a new link for every booking, so the event type itself has no details to fill in. */
export const makesOwnLink = (type: string) => type === 'zoom' || type === 'google_meet'

export const isLink = (text: string | null | undefined): text is string => Boolean(text && /^https?:\/\/\S+$/i.test(text))

/** What a guest sees about where to meet, or null when the host left it blank. */
export function guestMeetingDetail(b: { locationType: LocationType; locationDetail: string | null }, hostName: string): string | null {
  // In our words rather than the host's: “I” could be anyone in an email from us.
  if (hostSendsLink(b)) return `${hostName} will email you the meeting link before you meet.`
  return b.locationDetail ?? (makesOwnLink(b.locationType) ? `${hostName} will send you the meeting link.` : null)
}

/** A deadline, e.g. "Friday, December 26 at 3:00 PM PST". */
export function byText(at: Date, timeZone: string) {
  const day = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'long', month: 'long', day: 'numeric' }).format(at)
  return `${day} at ${plainTime(new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(at))}`
}
