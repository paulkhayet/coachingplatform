'use client'

import { useEffect, useRef } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { BadgeCheck, Building2, HandCoins, Inbox, KeyRound, Link2, Plug, UserRound } from 'lucide-react'
import { cn } from '@/lib/utils'

const sections = [
  { href: '/app/settings', label: 'Profile', icon: UserRound },
  { href: '/app/settings/integrations', label: 'Integrations', icon: Plug },
  { href: '/app/settings/business', label: 'Business', icon: Building2, personalLabel: 'Booking page', personalIcon: Link2 },
  // The team dashboard's settings (D-074).
  { href: '/app/settings/intake', label: 'Intake form', icon: Inbox, managerOnly: true, coaching: true },
  { href: '/app/settings/coach-pay', label: 'Coach pay', icon: HandCoins, ownerOnly: true, coaching: true },
  { href: '/app/settings/plan', label: 'Plan', icon: BadgeCheck, ownerOnly: true },
  { href: '/app/settings/account', label: 'Account', icon: KeyRound },
]

export function SettingsNav({ owner, manager, personal, coaching }: { owner: boolean; manager: boolean; personal: boolean; coaching: boolean }) {
  const path = usePathname()
  const row = useRef<HTMLElement>(null)
  // On a phone the row can be wider than the screen: bring the section that's open into view.
  useEffect(() => {
    const el = row.current
    const open = el?.querySelector<HTMLElement>('[aria-current]')
    if (el && open) el.scrollLeft = open.offsetLeft - (el.clientWidth - open.offsetWidth) / 2
  }, [path])
  return (
    <nav ref={row} aria-label="Settings sections" className="relative -mx-4 flex gap-1 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0 lg:sticky lg:top-8 lg:flex-col lg:gap-0.5 lg:self-start lg:overflow-visible">
      {sections.filter((section) => (!section.ownerOnly || owner) && (!section.managerOnly || manager) && (!section.coaching || coaching)).map((section) => {
        const Icon = (personal && section.personalIcon) || section.icon
        // A page inside a section, like upgrading from Plan, keeps it lit. Profile's address starts all of them.
        const active = path === section.href || (section.href !== '/app/settings' && path.startsWith(`${section.href}/`))
        return (
          <Link key={section.href} href={section.href} aria-current={active ? 'page' : undefined}
            className={cn('flex h-9 shrink-0 items-center gap-2.5 rounded-md px-3 text-sm whitespace-nowrap transition-colors lg:h-8 lg:px-2 focus-ring-inset',
              active ? 'bg-accent text-accent-foreground font-medium' : 'text-muted-foreground hover:text-foreground lg:hover:bg-muted')}>
            <Icon className="size-4 max-lg:hidden" aria-hidden="true" />
            {(personal && section.personalLabel) || section.label}
          </Link>
        )
      })}
    </nav>
  )
}
