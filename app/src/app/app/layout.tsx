import { ChevronsUpDown, ExternalLink } from 'lucide-react'
import { workspacePlan } from '@/lib/billing/server'
import { isStripeConfigured } from '@/lib/stripe/server'
import { Logo } from '@/components/brand'
import { Avatar } from '@/components/ui/avatar'
import { requireWorkspace } from '@/lib/workspace'
import { profilePhotoUrl } from '@/lib/profile-photo'
import { businessLogoUrl } from '@/lib/business-logo'
import { bookingPath } from '@/lib/booking/links'
import { canSeePricing, canUseDashboard, roleLabel } from '@/lib/roles'
import { AccountMenu } from './account-menu'
import { Nav, SettingsLink, TabBar, UpgradeLink } from './nav'
import { BusinessSwitcher } from './business-switcher'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, membership, business, workspaces } = await requireWorkspace()
  const showPricing = canSeePricing(membership.role)
  const [photo, plan] = await Promise.all([profilePhotoUrl(user.avatarPath), workspacePlan(business.id)])
  const personal = business.kind === 'personal'
  const coaching = business.coaching_enabled
  const showUpgrade = membership.role === 'owner' && plan.plan === 'free' && isStripeConfigured
  // Owners and administrators always see the Dashboard (with an upgrade card on Free);
  // coaches get their own inquiries once the plan includes it.
  const dashboard = !coaching ? null : canUseDashboard(membership.role) ? 'full' as const : plan.limits.teamDashboard && membership.coaches ? 'intake' as const : null
  // Someone with just their personal account has nothing to switch between: show their link instead.
  const identity = personal && workspaces.length === 1 ? (
    <a href={bookingPath(business.slug)} target="_blank" rel="noreferrer" className="hover:bg-sidebar-accent focus-visible:ring-ring/35 flex w-full min-w-0 items-center gap-2 rounded-md px-1 py-1.5 transition-colors outline-none focus-visible:ring-[3px]" aria-label="Open your booking page">
      <Avatar name={business.name} src={photo} className="size-8" />
      <span className="grid min-w-0 flex-1 leading-tight">
        <span className="truncate text-sm font-semibold">{business.name}</span>
        <span className="text-muted-foreground truncate text-xs">schedulefa.st{bookingPath(business.slug)}</span>
      </span>
      <ExternalLink className="text-muted-foreground size-3.5 shrink-0" aria-hidden="true" />
    </a>
  ) : (
    <BusinessSwitcher current={{ id: business.id, name: business.name, logoUrl: businessLogoUrl(business.logo_path) }} slug={business.slug} workspaces={workspaces} />
  )
  const nav = { coaching, team: !personal, showPricing, dashboard }
  return (
    <div className="flex min-h-svh">
      <aside className="bg-sidebar border-sidebar-border sticky top-0 hidden h-svh w-60 shrink-0 flex-col overflow-y-auto border-r p-3 md:flex">
        <div className="mb-4 px-1.5 pt-1.5"><Logo /></div>
        {identity}
        <div className="mt-5 flex-1"><Nav {...nav} /></div>
        {showUpgrade && <UpgradeLink label={personal ? 'Get Pro' : 'Get Team'} />}
        <SettingsLink />
        <div className="mt-2 border-t pt-2">
          <AccountMenu>
            <Avatar name={user.fullName} src={photo} className="size-7" />
            <span className="grid min-w-0 flex-1 leading-tight">
              <span className="truncate text-sm font-medium">{user.fullName}</span>
              <span className="text-muted-foreground truncate text-xs">{personal ? user.email : roleLabel[membership.role]}</span>
            </span>
            <ChevronsUpDown className="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
          </AccountMenu>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="bg-background/90 sticky top-0 z-20 flex h-14 items-center border-b px-3 backdrop-blur md:hidden">{identity}</header>
        {/* A page marked data-layout="flush" (the coaching dashboard) sets its own width. Phones keep room for the bar at the bottom. */}
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-6 pb-24 md:px-8 md:py-8 has-[[data-layout=flush]]:mx-0 has-[[data-layout=flush]]:max-w-none">{children}</main>
        <TabBar {...nav} />
      </div>
    </div>
  )
}
