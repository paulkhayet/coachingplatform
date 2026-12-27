import Link from 'next/link'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { pageHosts } from '@/lib/booking/server'
import { withoutGoogleCalendar } from '@/lib/google/server'
import { withoutZoom } from '@/lib/zoom/server'
import type { PageRow } from './defaults'

/** Hosts whose bookings would get no meeting link, because they haven't connected what makes it. */
export async function MissingConnections({ page, personal }: { page: Pick<PageRow, 'id' | 'host_membership_id' | 'needs_everyone' | 'location_type'>; personal: boolean }) {
  const zoom = page.location_type === 'zoom'
  // Google Meet links come from the host's Google Calendar.
  if (!zoom && page.location_type !== 'google_meet') return null
  const hosts = await pageHosts({ id: page.id, hostMembershipId: page.host_membership_id })
  const missing = await (zoom ? withoutZoom : withoutGoogleCalendar)(hosts)
  // When several people host together, one of them being connected is enough to make the link (D-095).
  if (!missing.length || (page.needs_everyone && missing.length < hosts.length)) return null
  const who = `${missing.join(', ')} ${missing.length === 1 ? 'hasn’t' : 'haven’t'} connected`
  return (
    <Alert variant="warning"><AlertDescription>
      {zoom ? `${who} Zoom, so their bookings on this page won’t get a meeting link. They can connect it in Settings → Integrations.`
        : personal
          ? <p>Google Calendar isn’t connected, so bookings won’t get a Google Meet link. <Link href="/app/settings/integrations" className="text-primary hover:underline">Connect it</Link>, or choose another place to meet.</p>
          : `${who} Google Calendar, so their bookings on this page won’t get a Google Meet link. They can connect it in Settings → Integrations.`}
    </AlertDescription></Alert>
  )
}
