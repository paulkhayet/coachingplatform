'use client'

import { Moon, Sun } from 'lucide-react'
import { Button } from '@/components/ui/button'

export function toggleTheme() {
  const dark = document.documentElement.classList.toggle('dark')
  try {
    localStorage.setItem('sf-theme', dark ? 'dark' : 'light')
  } catch {
    /* storage unavailable */
  }
}

export function ThemeToggle() {
  return (
    <Button variant="ghost" size="icon-sm" onClick={toggleTheme} aria-label="Toggle dark mode">
      <Sun className="dark:hidden" />
      <Moon className="hidden dark:block" />
    </Button>
  )
}
