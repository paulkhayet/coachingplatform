import Link from 'next/link'
import { Video } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { report } from '@/lib/report'
import { PLAN_PATH, ZOOM_HELP_PATH } from '@/lib/settings-paths'
import { getZoomConnection, isZoomConfigured } from '@/lib/zoom/server'
import { disconnectZoomAction } from './actions'
import { Connection, Facts } from './connection'

const outcomes: Record<string, { ok: boolean; text: string }> = {
  connected: { ok: true, text: 'Zoom connected. Set an event type’s “Where” to Zoom, and each booking gets its own meeting link.' },
  disconnected: { ok: true, text: 'Zoom disconnected, and schedulefa.st’s access was removed. Links already sent still work.' },
  denied: { ok: false, text: 'Zoom wasn’t connected because access wasn’t allowed.' },
  expired: { ok: false, text: 'That connection attempt expired. Try again.' },
  error: { ok: false, text: 'We couldn’t connect Zoom. Try again in a moment.' },
  not_configured: { ok: false, text: 'Zoom isn’t available on your account yet.' },
}

/**
 * D-038: each host connects their own Zoom account, and event types set to Zoom make a meeting per booking.
 * `upgradeTo` is the plan that has Zoom, for an account that doesn't.
 */
export async function ZoomCard({ userId, outcome, available, upgradeTo }: { userId: string; outcome?: string; available: boolean; upgradeTo?: string }) {
  const message = outcome && Object.hasOwn(outcomes, outcome) ? outcomes[outcome] : undefined
  let connection: Awaited<ReturnType<typeof getZoomConnection>> | undefined
  let failed = false
  try {
    if (isZoomConfigured) connection = await getZoomConnection(userId)
  } catch (error) {
    report('Looking up the Zoom connection failed', error)
    failed = true
  }
  return (
    <Connection icon={Video} name="Zoom" description="Give every booking its own Zoom meeting link, created on your Zoom account. One connection works for every business you’re in."
      status={!connection ? null : connection.status === 'active' ? { tone: 'success', text: 'Connected' } : { tone: 'warning', text: 'Needs reconnecting' }}>
        {message && <Alert variant={message.ok ? 'success' : 'destructive'}><AlertDescription>{message.text}</AlertDescription></Alert>}
        {!available ? null : failed ? (
          <Alert variant="warning"><AlertDescription>We couldn’t check your Zoom connection just now. Refresh to try again.</AlertDescription></Alert>
        ) : !connection ? (
          <>
            <Facts>{[
              'We create, move and delete meetings for your bookings, and nothing else.',
              'Use it on event types where “Where” is set to Zoom.',
              'You can disconnect at any time, here or in Zoom’s App Marketplace.',
            ]}</Facts>
            {upgradeTo && <p className="text-sm">Zoom links are part of {upgradeTo}.</p>}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
              {upgradeTo ? <Button asChild><Link href={PLAN_PATH}>See {upgradeTo}</Link></Button> : <Button asChild><a href="/api/zoom/connect">Connect Zoom</a></Button>}
              <Link href={ZOOM_HELP_PATH} className="text-primary text-sm hover:underline">How it works</Link>
            </div>
          </>
        ) : connection.status !== 'active' ? (
          <>
            <Alert variant="warning"><AlertDescription>{connection.lastError ?? 'Zoom needs to be reconnected.'} Until then, new Zoom bookings won’t get a meeting link.</AlertDescription></Alert>
            <div className="flex flex-wrap gap-2">
              <Button asChild><a href="/api/zoom/connect">Reconnect Zoom</a></Button>
              <form action={disconnectZoomAction}><Button type="submit" variant="ghost">Disconnect</Button></form>
            </div>
          </>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm">Connected as <span className="font-medium">{connection.zoomEmail}</span></p>
            <form action={disconnectZoomAction}><Button type="submit" variant="ghost" size="sm" className="text-muted-foreground">Disconnect Zoom</Button></form>
          </div>
        )}
    </Connection>
  )
}
