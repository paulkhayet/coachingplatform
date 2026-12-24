import type { Metadata } from 'next'
import Link from 'next/link'
import { Button } from '@/components/ui/button'

export const metadata: Metadata = { title: 'Page not found' }

/** Shown inside the app's layout (sidebar intact) when something was deleted or isn't theirs to see. */
export default function AppNotFound() {
  return (
    <div className="grid max-w-xl gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">We can’t find that page</h1>
      <p className="text-muted-foreground text-sm">It may have been deleted, or you may not have access to it from this account.</p>
      <Button asChild className="justify-self-start"><Link href="/app">Go to Today</Link></Button>
    </div>
  )
}
