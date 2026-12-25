'use client'

import { ThemeSync } from '@/components/theme-sync'
import PageError from './error'
import type { Problem } from '@/components/went-wrong'
import './globals.css'

/** When even the frame around every page fails, so it brings its own. */
export default function GlobalError(problem: Problem) {
  return (
    <html lang="en">
      <body>
        <title>Something went wrong · schedulefa.st</title>
        <ThemeSync />
        <PageError {...problem} />
      </body>
    </html>
  )
}
