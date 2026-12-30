'use client'

import { useLayoutEffect, useState } from 'react'
import { LoaderCircle, TriangleAlert, WifiOff } from 'lucide-react'
import { StatusHeader } from '@/components/booking/guest-frame'
import { Button } from '@/components/ui/button'
import { connectionProblem, sentFromHere } from '@/lib/connection'

export type Problem = { error: Error & { digest?: string }; retry: () => void }

/** The last page that loaded again by itself. One that's cut off again within a minute stops and says so. */
let again = { path: '', at: 0 }
const loadedAgain = () => again.path === location.pathname && Date.now() - again.at < 60_000

/**
 * What every error page says: that it's us, what's safe, and a button that asks for the page again. When it was the
 * connection (D-185), a page that was cut off loads again by itself, and a form they've sent may have been saved.
 */
export function WentWrong({ error, retry, children }: Problem & { children: React.ReactNode }) {
  // One with a reference failed on the server.
  const lost = error.digest ? null : connectionProblem(error.message)
  const [now, setNow] = useState<'loading' | 'sent' | 'stopped'>('stopped')

  // Not while drawing: on the way to another page, the address only changes once this is on the screen.
  useLayoutEffect(() => {
    console.error(error)
    // The server has told us already about its own (D-143).
    if (!error.digest) navigator.sendBeacon?.('/api/problem', JSON.stringify({ message: `${error.name}: ${error.message}`.slice(0, 500), path: location.pathname }))
    if (!lost) return
    if (sentFromHere()) return setNow('sent')
    if (lost !== 'cut' || loadedAgain()) return setNow('stopped')
    setNow('loading')
    again = { path: location.pathname, at: Date.now() }
    retry()
    // Only when something fails, not when `retry` is a new function.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [error])

  const sent = now === 'sent'
  if (lost && now === 'loading') return <div role="status" className="text-sm"><StatusHeader icon={LoaderCircle} spin title="Loading the page again">The connection dropped for a moment.</StatusHeader></div>
  return (
    <div role="alert" className="grid grid-cols-1 gap-6 text-sm">
      {!lost ? <StatusHeader icon={TriangleAlert} title="Something went wrong">{children}</StatusHeader>
        : <StatusHeader icon={WifiOff} title="The connection dropped">{sent ? 'What you just sent may have been saved. Look for it before you send it again.' : 'This page didn’t finish loading. Check your internet connection, then try again.'}</StatusHeader>}
      <Button className="justify-self-center" onClick={() => retry()}>{sent ? 'Open the page again' : 'Try again'}</Button>
      {error.digest && <p className="text-muted-foreground text-center text-xs">Reference: {error.digest}</p>}
    </div>
  )
}
