'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { CalendarCheck, CalendarClock, ContactRound, Ellipsis, Home, Inbox, LayoutDashboard, Link2, Package, Settings, Sparkles, UsersRound } from 'lucide-react'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { PLAN_PATH } from '@/lib/settings-paths'
import { cn } from '@/lib/utils'
import { AccountItems } from './account-menu'

type Item = { href: string; label: string; icon: typeof Home; coaching?: boolean; pricing?: boolean; team?: boolean; /** In the bar on phones. The rest are under More. */ main?: boolean }

/** The team dashboard (D-074): everything for owners and administrators, their own inquiries for coaches. */
const dashboardItems: Record<'full' | 'intake', Item> = {
  full: { href: '/app/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  intake: { href: '/app/dashboard/intake', label: 'Inquiries', icon: Inbox },
}

const items: Item[] = [
  { href: '/app', label: 'Today', icon: Home, main: true },
  { href: '/app/bookings', label: 'Bookings', icon: CalendarCheck, main: true },
  { href: '/app/booking-pages', label: 'Event types', icon: Link2, main: true },
  { href: '/app/clients', label: 'Clients', icon: ContactRound, coaching: true },
  { href: '/app/coaching-packages', label: 'Coaching packages', icon: Package, coaching: true, pricing: true },
  { href: '/app/availability', label: 'Availability', icon: CalendarClock, main: true },
  { href: '/app/team', label: 'Team', icon: UsersRound, team: true },
]
const settings: Item = { href: '/app/settings', label: 'Settings', icon: Settings }

/** Coaching and Team appear only for workspaces that have them (D-077). */
export type NavOptions = { coaching: boolean; team: boolean; showPricing?: boolean; dashboard?: 'full' | 'intake' | null }

function visible({ coaching, team, showPricing = false, dashboard = null }: NavOptions) {
  const [today, ...rest] = items.filter((it) => (coaching || !it.coaching) && (team || !it.team) && (showPricing || !it.pricing))
  return [today, ...(dashboard ? [dashboardItems[dashboard]] : []), ...rest]
}

const isActive = (path: string, item: Item) => (item.href === '/app' ? path === '/app' : path.startsWith(item.href))

function NavLink({ item }: { item: Item }) {
  const active = isActive(usePathname(), item)
  return (
    <Link href={item.href} aria-current={active ? 'page' : undefined} className={cn('text-sidebar-foreground hover:bg-sidebar-accent focus-visible:ring-ring/35 flex h-8 items-center gap-2.5 rounded-md px-2 text-sm transition-colors outline-none focus-visible:ring-[3px]', active && 'bg-sidebar-accent text-sidebar-accent-foreground font-medium')}>
      <item.icon className={cn('size-4', active && 'text-primary')} /> {item.label}
    </Link>
  )
}

/** The main sections, down the side. Settings sits apart, at the bottom. */
export function Nav(options: NavOptions) {
  return <nav aria-label="Main" className="grid gap-0.5">{visible(options).map((it) => <NavLink key={it.href} item={it} />)}</nav>
}

export function SettingsLink() {
  return <nav aria-label="Settings" className="grid"><NavLink item={settings} /></nav>
}

const tab = 'text-muted-foreground focus-visible:ring-ring/35 grid h-14 min-w-0 content-center justify-items-center gap-1 rounded-md text-[0.6875rem] leading-none transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-inset'

/** The same sections on a phone: along the bottom, in reach of a thumb. */
export function TabBar(options: NavOptions) {
  const path = usePathname()
  const all = visible(options)
  const more = [...all.filter((it) => !it.main), settings]
  const moreActive = more.some((it) => isActive(path, it))
  return (
    <nav aria-label="Main" className="bg-background/95 fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t px-1 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
      {all.filter((it) => it.main).map((it) => {
        const active = isActive(path, it)
        return (
          <Link key={it.href} href={it.href} aria-current={active ? 'page' : undefined} className={cn(tab, active && 'text-primary font-medium')}>
            <it.icon className="size-5" aria-hidden="true" /> {it.label}
          </Link>
        )
      })}
      <DropdownMenu>
        <DropdownMenuTrigger className={cn(tab, 'data-[state=open]:text-foreground', moreActive && 'text-primary font-medium')}>
          <Ellipsis className="size-5" aria-hidden="true" /> More
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" side="top" sideOffset={8} className="w-52 [&_[role=menuitem]]:min-h-10">
          {more.map((it) => (
            <DropdownMenuItem key={it.href} asChild>
              <Link href={it.href} aria-current={isActive(path, it) ? 'page' : undefined} className={cn(isActive(path, it) && 'font-medium')}><it.icon /> {it.label}</Link>
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <AccountItems />
        </DropdownMenuContent>
      </DropdownMenu>
    </nav>
  )
}

/** Pages that say what an upgrade adds for themselves, so nobody is told twice on one screen. */
const SAYS_IT_ITSELF = ['/app/booking-pages', '/app/team', '/app/settings']

export function UpgradeLink({ label }: { label: string }) {
  const path = usePathname()
  if (SAYS_IT_ITSELF.some((p) => path.startsWith(p))) return null
  return (
    <Link href={PLAN_PATH} className="bg-primary/5 hover:bg-primary/10 border-primary/20 focus-visible:ring-ring/35 mb-2 flex items-center gap-2 rounded-md border px-2 py-1.5 text-xs transition-colors outline-none focus-visible:ring-[3px]">
      <Sparkles className="text-primary size-3.5 shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1"><span className="font-medium">Free plan</span> · {label}</span>
    </Link>
  )
}
