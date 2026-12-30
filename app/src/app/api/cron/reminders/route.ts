import { timingSafeEqual } from 'node:crypto'
import { expireOldHolds, retryCalendarChanges, retryZoomChanges, sendAutoEmails, sendDueReminders, sendUnsentEmails, tellLapsedRequests } from '@/lib/booking/server'
import { scheduleRan } from '@/lib/health'
import { clearVisitKeys } from '@/lib/booking/visits'
import { clearOldLimits } from '@/lib/rate-limit'
import { report } from '@/lib/report'
import { sendWebhooks } from '@/lib/webhooks/server'

// Sends booking reminders and emails that couldn't go out before, repairs calendars and tidies up (D-056, D-079, D-092, D-123). Call it every 15 minutes with "Authorization: Bearer <CRON_SECRET>"
// (Supabase pg_cron + pg_net, or Vercel Cron, which sends that header itself). Safe to call often:
// each booking is claimed before its reminder is sent.

/** Longer than reminders are allowed to run (REMINDER_RUN_MS), so a run isn't cut off between a claim and its email. */
export const maxDuration = 120

function authorized(request: Request) {
  const secret = process.env.CRON_SECRET
  const given = request.headers.get('authorization') ?? ''
  if (!secret) return false
  const a = Buffer.from(given)
  const b = Buffer.from(`Bearer ${secret}`)
  return a.length === b.length && timingSafeEqual(a, b)
}

async function run(request: Request) {
  if (!authorized(request)) return new Response('Unauthorized', { status: 401 })
  const now = new Date()
  // One job going wrong doesn't stop the others. A 500 makes it show up in the logs.
  let ok = true
  const attempt = async <T,>(job: string, work: () => Promise<T>) => {
    try {
      return await work()
    } catch (error) {
      report(`Scheduled job failed: ${job}`, error)
      ok = false
      return null
    }
  }
  // First, so a confirmation comes before its reminder.
  const unsent = await attempt('unsent emails', () => sendUnsentEmails(now))
  const reminders = await attempt('reminders', () => sendDueReminders(now))
  const automatic = await attempt('automatic emails', () => sendAutoEmails(now))
  const expiredHolds = await attempt('expired holds', () => expireOldHolds(now))
  const lapsedRequests = await attempt('requests that ran out', () => tellLapsedRequests(now))
  // Before the calendars, so a new link is on them too.
  const zoom = await attempt('Zoom changes', () => retryZoomChanges(now))
  const calendars = await attempt('calendar changes', () => retryCalendarChanges(now))
  const webhooks = await attempt('webhooks', () => sendWebhooks(now))
  await attempt('old limits', () => clearOldLimits())
  await attempt('old visits', () => clearVisitKeys(now))
  // For /api/health. What went wrong has been reported by now; this only says that it ran.
  await attempt('saying it ran', () => scheduleRan())
  return Response.json({ ok, unsent, reminders, automatic, expiredHolds, lapsedRequests, zoom, calendars, webhooks }, { status: ok ? 200 : 500 })
}

export const GET = run
export const POST = run
