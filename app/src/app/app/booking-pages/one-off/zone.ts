import 'server-only'
import { eq } from 'drizzle-orm'
import { adminDb } from '@/db/server'
import { availabilitySchedules } from '@/db/schema'

/** The time zone someone's own hours are in, or the business's until they've set any. */
export async function myZone(userId: string, businessZone: string) {
  const [mine] = await adminDb().select({ timezone: availabilitySchedules.timezone }).from(availabilitySchedules).where(eq(availabilitySchedules.userId, userId)).limit(1)
  return mine?.timezone ?? businessZone
}
