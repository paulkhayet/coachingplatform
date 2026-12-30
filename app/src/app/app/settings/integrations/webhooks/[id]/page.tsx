import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { Dots } from '@/components/booking/booking-list'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { StatusBadge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { WEBHOOKS_HELP_PATH, WEBHOOKS_PATH } from '@/lib/settings-paths'
import { recentDeliveries } from '@/lib/webhooks/server'
import { eventLabel } from '@/lib/webhooks/words'
import { myWebhook } from '../access'
import { WebhookStatus } from '../status'
import { Secret, TryWebhook, WebhookMenu } from '../webhook-buttons'
import { EditWebhook } from '../webhook-form'

export const metadata: Metadata = { title: 'Webhook' }

/** One webhook: where it goes, what we sign with, and how the last ones went (D-175). */
export default async function WebhookPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ made?: string }> }) {
  const [{ id }, { made }] = await Promise.all([params, searchParams])
  const found = await myWebhook(id)
  if (!found) notFound()
  const { hook, business } = found
  const recent = await recentDeliveries(hook.id)
  const time = new Intl.DateTimeFormat('en-US', { timeZone: business.timezone, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
  return (
    <div className="grid max-w-3xl grid-cols-1 gap-5">
      <Link href={WEBHOOKS_PATH} className="text-muted-foreground hover:text-foreground -my-1 flex items-center gap-1.5 justify-self-start py-1 text-sm"><ArrowLeft className="size-4" aria-hidden="true" /> Webhooks</Link>
      {made && <Alert variant="success"><AlertDescription>Added. Send an example to check that it arrives.</AlertDescription></Alert>}
      {hook.offReason === 'failing' && <Alert variant="warning"><AlertDescription>We turned this off on {time.format(hook.offAt!)}, because it hadn’t answered for three days. It won’t hear about bookings it missed.</AlertDescription></Alert>}
      {hook.offReason === 'gone' && <Alert variant="warning"><AlertDescription>Your software told us on {time.format(hook.offAt!)} that it doesn’t want these any more, so we turned this off.</AlertDescription></Alert>}
      {!hook.offAt && hook.failingSince && <Alert variant="warning"><AlertDescription>Nothing has got through since {time.format(hook.failingSince)}. We keep trying for three days, then turn it off and email you.</AlertDescription></Alert>}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="grid min-w-0 gap-1.5">
              <CardTitle className="flex flex-wrap items-center gap-x-2.5 gap-y-1"><span className="min-w-0 break-all">{new URL(hook.url).host}</span><WebhookStatus hook={hook} /></CardTitle>
              <CardDescription className="break-all">{hook.url}</CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2"><EditWebhook key={`${hook.url}${hook.events}`} id={hook.id} before={{ url: hook.url, events: hook.events }} /><WebhookMenu id={hook.id} on={!hook.offAt} /></div>
          </div>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-5 text-sm">
          <div className="grid gap-1"><h2 className="font-medium">Hears about bookings that are</h2><Dots>{hook.events.map(eventLabel)}</Dots></div>
          <div className="grid gap-2">
            <h2 className="font-medium">Signing secret</h2>
            <p className="text-muted-foreground">Your software can use this to check that a message really came from us. Keep it to yourself. <Link href={`${WEBHOOKS_HELP_PATH}#checking`} className="text-primary hover:underline">How to check</Link></p>
            <Secret id={hook.id} />
          </div>
          <TryWebhook id={hook.id} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Latest</CardTitle><CardDescription>{recent.length ? 'From the last 30 days.' : 'Nothing yet. Bookings show up here as they’re sent.'}</CardDescription></CardHeader>
        {recent.length > 0 && (
          <CardContent>
            <ul className="divide-y rounded-lg border">
              {recent.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-4 py-3">
                  <div className="grid min-w-0 gap-0.5">
                    <p className="text-sm font-medium break-words">{eventLabel(d.event)}: {d.about}</p>
                    <Dots>{[time.format(d.createdAt), d.lastError, d.nextTryAt && d.attempts > 0 && `Trying again ${time.format(d.nextTryAt)}`]}</Dots>
                  </div>
                  {d.deliveredAt ? <StatusBadge tone="success">Arrived</StatusBadge> : d.nextTryAt ? <StatusBadge tone="warning">{d.attempts ? 'Trying again' : 'Sending'}</StatusBadge> : <StatusBadge tone="danger">Didn’t arrive</StatusBadge>}
                </li>
              ))}
            </ul>
          </CardContent>
        )}
      </Card>
    </div>
  )
}
