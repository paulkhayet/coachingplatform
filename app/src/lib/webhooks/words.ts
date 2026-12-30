import type { WebhookEvent } from '@/db/schema'

/** What each one is called in the app (D-175). */
export const EVENTS: { event: WebhookEvent; label: string; hint: string }[] = [
  { event: 'booking.created', label: 'Booked', hint: 'Someone books, or you book for them. For requests and paid bookings, once it’s confirmed.' },
  { event: 'booking.moved', label: 'Moved', hint: 'It has a new time or a new host.' },
  { event: 'booking.cancelled', label: 'Cancelled', hint: 'By the guest or by you.' },
]
export const eventLabel = (event: WebhookEvent) => EVENTS.find((e) => e.event === event)!.label
