import 'server-only'
import { paymentAccount } from '@/lib/booking/server'
import type { TemplatePart } from '@/lib/booking/template-parts'
import { isGoogleCalendarConfigured } from '@/lib/google/server'
import type { Workspace } from '@/lib/workspace'
import { zoomForHost } from '@/lib/zoom/server'
import { groupsOf } from '../../team/groups/data'
import type { PageDefaults } from '../defaults'
import { BookingPageForm } from '../form'
import { coachOptions, usualHours } from '../hosts'
import { senderLook } from '../look'
import { putTemplate } from './actions'
import { TemplateChoices } from './choices'

/** The event type form, for a template: who gets it and what stays the same take the place of who hosts. */
export async function TemplateEditor({ workspace: { user, business, membership }, id, defaults, chosen, everyone, locked, bottom, saved }: { workspace: Workspace; id: string | null; defaults: PageDefaults; chosen: string[]; everyone: boolean; locked: TemplatePart[]; bottom: string; saved?: boolean }) {
  const [groups, people, zoom, account, hours, look] = await Promise.all([groupsOf(business.id), coachOptions(business.id), zoomForHost(user), paymentAccount(business.id), usualHours(user.id, membership.id), senderLook({ business, user })])
  return (
    <BookingPageForm action={putTemplate.bind(null, id)} defaults={defaults} usualHours={hours} look={look} hostName={people[0]?.name ?? user.fullName} businessSlug={business.slug} submitLabel={id ? 'Save changes' : <span>Create<span className="max-sm:sr-only"> template</span></span>} saved={saved}
      paymentsReady={Boolean(account)} zoomAvailable={zoom.available} meetAvailable={isGoogleCalendarConfigured} connectGoogle={false} connectZoom={false} status="on"
      template={{ choices: <TemplateChoices groups={groups} people={people} chosen={chosen} everyone={everyone} locked={locked} />, bottom: <p className="text-sm">{bottom}</p> }} />
  )
}
