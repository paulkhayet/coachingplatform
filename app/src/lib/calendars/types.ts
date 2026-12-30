export interface CalendarSummary {
  id: string
  name: string
  primary: boolean
  /** Bookings can only go on calendars they own. */
  owned: boolean
}

export interface BookingEvent {
  summary: string
  description?: string
  start: Date
  end: Date
  timeZone: string
  location?: string
  attendees?: { email: string; displayName?: string }[]
  /** Our booking ID, stored privately on the event so we can find it again. */
  bookingId: string
  /** Whether their calendar emails attendees an invitation or update, or not. */
  notify?: boolean
  /** Give the event its own Google Meet link (D-078). Only when creating: later changes keep the link. */
  meet?: boolean
}

/** `alreadyInvited`: an earlier attempt worked without our knowing, so the guest has been invited. */
export interface MadeEvent { id: string; meetUrl: string | null; alreadyInvited?: boolean }
