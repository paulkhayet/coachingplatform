'use client'

import { useEffect } from 'react'
import { sourceFrom } from '@/lib/booking/visit-source'

/** Where they came from, worked out once: going from one of our pages to the next doesn't change it. */
let source: string | null | undefined

/** Tells us someone opened a booking page, or chose a time on it (D-146). Saves nothing in their browser. */
export function countVisit(business: string, page: string | null, choseTime = false) {
  if (source === undefined) source = sourceFrom(location.search, document.referrer, location.hostname)
  // It doesn't matter to them whether this works.
  fetch('/api/visit', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ business, page, choseTime, source }) }).catch(() => {})
}

/** Counts a visit once the page is really looked at, so ones a browser loads ahead of time don't count. */
export function CountVisit({ business, page }: { business: string; page: string | null }) {
  useEffect(() => {
    const count = () => {
      if (document.visibilityState !== 'visible') return
      document.removeEventListener('visibilitychange', count)
      countVisit(business, page)
    }
    document.addEventListener('visibilitychange', count)
    count()
    return () => document.removeEventListener('visibilitychange', count)
  }, [business, page])
  return null
}
