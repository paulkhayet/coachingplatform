'use client'

import Link from 'next/link'
import { Check, ChevronsUpDown, Plus, UserRound } from 'lucide-react'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { BusinessMark } from '@/components/business-mark'
import { roleLabel } from '@/lib/roles'
import { bookingPath } from '@/lib/booking/links'
import type { MemberRole } from '@/db/schema'
import { switchBusiness } from './switch-actions'

/** The business name in the sidebar, which opens a menu to switch between businesses (D-057). */
export function BusinessSwitcher({ current, slug, workspaces }: { current: { id: string; name: string; logoUrl: string | null }; slug: string; workspaces: { businessId: string; name: string; role: MemberRole; kind: 'personal' | 'business' }[] }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="hover:bg-sidebar-accent data-[state=open]:bg-sidebar-accent focus-visible:ring-ring/35 flex w-full min-w-0 items-center gap-2 rounded-md px-1 py-1.5 text-left transition-colors outline-none focus-visible:ring-[3px]">
        <BusinessMark name={current.name} logoUrl={current.logoUrl} className="size-8 text-sm" />
        <div className="grid min-w-0 flex-1 leading-tight">
          <span className="truncate text-sm font-semibold">{current.name}</span>
          <span className="text-muted-foreground truncate text-xs">schedulefa.st{bookingPath(slug)}</span>
        </div>
        <ChevronsUpDown className="text-muted-foreground size-4 shrink-0" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel className="text-muted-foreground text-xs font-normal">Your accounts</DropdownMenuLabel>
        {workspaces.map((w) => (
          <form key={w.businessId} action={switchBusiness}>
            <input type="hidden" name="businessId" value={w.businessId} />
            <DropdownMenuItem asChild>
              <button type="submit" className="flex w-full items-center gap-2">
                <span className="grid min-w-0 flex-1 text-left leading-tight">
                  <span className="truncate">{w.name}</span>
                  <span className="text-muted-foreground text-xs">{w.kind === 'personal' ? 'Personal' : roleLabel[w.role]}</span>
                </span>
                {w.businessId === current.id && <Check className="size-4" />}
              </button>
            </DropdownMenuItem>
          </form>
        ))}
        <DropdownMenuSeparator />
        {!workspaces.some((w) => w.kind === 'personal') && (
          <DropdownMenuItem asChild>
            <Link href="/onboarding?personal=1" className="flex items-center gap-2"><UserRound className="size-4" /> Create your personal page</Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem asChild>
          <Link href="/onboarding?another=1" className="flex items-center gap-2"><Plus className="size-4" /> Create another business</Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
