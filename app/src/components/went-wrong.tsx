'use client'

import { useEffect } from 'react'
import { TriangleAlert } from 'lucide-react'
import { StatusHeader } from '@/components/booking/guest-frame'
import { Button } from '@/components/ui/button'

export type Problem = { error: Error & { digest?: string }; retry: () => void }

/** What every error page says: that it's us, what's safe, and a button that asks for the page again. */
export function WentWrong({ error, retry, children }: Problem & { children: React.ReactNode }) {
  useEffect(() => {
    console.error(error)
    // One with a reference failed on the server, which has told us already (D-143).
    if (!error.digest) navigator.sendBeacon?.('/api/problem', JSON.stringify({ message: `${error.name}: ${error.message}`.slice(0, 500), path: location.pathname }))
  }, [error])
  return (
    <div role="alert" className="grid grid-cols-1 gap-6 text-sm">
      <StatusHeader icon={TriangleAlert} title="Something went wrong">{children}</StatusHeader>
      <Button className="justify-self-center" onClick={() => retry()}>Try again</Button>
      {error.digest && <p className="text-muted-foreground text-center text-xs">Reference: {error.digest}</p>}
    </div>
  )
}
