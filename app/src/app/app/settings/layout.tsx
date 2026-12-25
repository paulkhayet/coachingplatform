import { canManageTeam, canUseDashboard } from '@/lib/roles'
import { PageHeader } from '@/components/ui/page-header'
import { requireWorkspace } from '@/lib/workspace'
import { SettingsNav } from './nav'

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const { business, membership } = await requireWorkspace()
  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title="Settings">{business.kind === 'personal' ? 'Your profile, booking page and connections.' : `Manage your account and settings for ${business.name}.`}</PageHeader>
      {/* Section menu on the left where there’s room; a row above the content where there isn’t. */}
      <div className="grid gap-6 lg:grid-cols-[10rem_minmax(0,1fr)] lg:gap-8">
        <SettingsNav owner={canManageTeam(membership.role)} manager={canUseDashboard(membership.role)} personal={business.kind === 'personal'} coaching={business.coaching_enabled} />
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  )
}
