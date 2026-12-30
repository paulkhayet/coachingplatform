import { z } from 'zod'
import { answer, refuse, withKey } from '@/lib/api/respond'
import { latestEvents } from '@/lib/webhooks/payload'
import { EVENTS } from '@/lib/webhooks/words'

const Asked = z.object({ event: z.enum(EVENTS.map((e) => e.event) as [(typeof EVENTS)[number]['event']]).default('booking.created'), limit: z.coerce.number().int().min(1).max(25).default(3) })

/**
 * The latest bookings, exactly as they'd arrive for this kind of event (D-176). Zapier shows them to whoever is setting up a
 * Zap, to choose fields from. Before anyone has booked, it's a made-up one.
 */
export const GET = (request: Request) => withKey(request, async ({ business }) => {
  const asked = Asked.safeParse(Object.fromEntries(new URL(request.url).searchParams))
  if (!asked.success) return refuse(400, `"event" has to be one of ${EVENTS.map((e) => e.event).join(', ')}, and "limit" from 1 to 25.`)
  return answer(await latestEvents(business.id, asked.data.event, asked.data.limit))
})
