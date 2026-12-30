'use client'

import Link from 'next/link'
import { BookOpen, LogOut, Moon, Sun, UserRound } from 'lucide-react'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { toggleTheme } from '@/components/theme-toggle'
import { HELP_PATH } from '@/lib/settings-paths'
import { signOut } from '../(auth)/actions'

/** Documentation, light or dark, and signing out: at the end of both menus. */
export function AccountItems() {
  return (
    <>
      <DropdownMenuItem asChild><Link href={HELP_PATH} target="_blank"><BookOpen /> Documentation</Link></DropdownMenuItem>
      <DropdownMenuItem onSelect={toggleTheme}>
        <Moon className="dark:hidden" /><Sun className="hidden dark:block" />
        <span className="dark:hidden">Dark mode</span><span className="hidden dark:inline">Light mode</span>
      </DropdownMenuItem>
      <form action={signOut}>
        <DropdownMenuItem asChild><button type="submit" className="w-full"><LogOut /> Sign out</button></DropdownMenuItem>
      </form>
    </>
  )
}

/** Who's signed in, at the bottom of the sidebar. */
export function AccountMenu({ children }: { children: React.ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="hover:bg-sidebar-accent data-[state=open]:bg-sidebar-accent flex w-full items-center gap-2.5 rounded-md px-1.5 py-1.5 text-left transition-colors focus-ring">{children}</DropdownMenuTrigger>
      <DropdownMenuContent align="start" side="top" className="w-(--radix-dropdown-menu-trigger-width)">
        <DropdownMenuItem asChild><Link href="/app/settings"><UserRound /> Your profile</Link></DropdownMenuItem>
        <DropdownMenuSeparator />
        <AccountItems />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
