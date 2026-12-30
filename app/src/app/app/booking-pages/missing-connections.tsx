import Link from 'next/link'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { placeOf } from '@/lib/booking/hosting'
import { hostsOf } from '@/lib/booking/server'
import { withoutAccount } from '@/lib/calendars/accounts'
import { withoutZoom } from '@/lib/zoom/server'
import type { PageRow } from './defaults'

type Page = Pick<PageRow, 'id' | 'host_membership_id' | 'needs_everyone' | 'location_type' | 'location_detail'>

/** Hosts whose bookings would get no meeting link, because they haven't connected what makes it. */
export async function MissingConnections({ page, personal }: { page: Page; personal: boolean }) {
  const hosts = await hostsOf({ id: page.id, hostMembershipId: page.host_membership_id })
  const place = { locationType: page.location_type as Parameters<typeof placeOf>[0]['locationType'], locationDetail: page.location_detail, needsEveryone: page.needs_everyone }
  // Each can have a place of their own (D-150).
  const meeting = (type: string) => hosts.filter((h) => placeOf(place, h).locationType === type).map((h) => h.id)
  const find = async (ids: string[], without: (ids: string[]) => Promise<string[]>) => {
    const missing = await without(ids)
    // When several people host together, one of them being connected is enough to make the link (D-095).
    return page.needs_everyone && missing.length < ids.length ? [] : missing
  }
  // Google Meet links come from the host's Google Calendar.
  const [zoom, google] = await Promise.all([find(meeting('zoom'), withoutZoom), find(meeting('google_meet'), (ids) => withoutAccount(ids, 'google'))])
  const who = (missing: string[]) => `${new Intl.ListFormat('en', { type: 'conjunction' }).format(missing)} ${missing.length === 1 ? 'hasn’t' : 'haven’t'} connected`
  return (
    <>
      {zoom.length > 0 && <Alert variant="warning"><AlertDescription>{who(zoom)} Zoom, so their bookings on this page won’t get a meeting link. They can connect it in Settings → Integrations.</AlertDescription></Alert>}
      {google.length > 0 && (
        <Alert variant="warning"><AlertDescription>
          {personal
            ? <p>Google Calendar isn’t connected, so bookings won’t get a Google Meet link. <Link href="/app/settings/integrations" className="text-primary hover:underline">Connect it</Link>, or choose another place to meet.</p>
            : `${who(google)} Google Calendar, so their bookings on this page won’t get a Google Meet link. They can connect it in Settings → Integrations.`}
        </AlertDescription></Alert>
      )}
    </>
  )
}
