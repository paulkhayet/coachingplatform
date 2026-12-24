'use client'

import { useLayoutEffect } from 'react'

/**
 * Applies dark mode when the script in the root layout couldn't. Next.js builds a page in the browser when it
 * turns out to be missing, and scripts don't run there. Everywhere else this changes nothing.
 */
export function ThemeSync() {
  useLayoutEffect(() => {
    if (location.pathname.startsWith('/embed/')) return
    try {
      const saved = localStorage.getItem('sf-theme')
      document.documentElement.classList.toggle('dark', saved ? saved === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches)
    } catch {
      /* storage unavailable */
    }
  }, [])
  return null
}
