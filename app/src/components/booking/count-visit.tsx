'use client'

import { useEffect } from 'react'
import { sourceFrom } from '@/lib/booking/visit-source'

/** Where they came from, worked out once: going from one of our pages to the next doesn't change it. */
let source: string | null | undefined

/** Saves nothing in their browser, and it doesn't matter to them whether it works. */
function tell(what: Record<string, unknown>) {
  noteSource()
  fetch('/api/visit', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...what, source }) }).catch(() => {})
}

/** Keeps where they came from while they answer a form first (D-165), for when they reach a booking page. */
export function noteSource() {
  if (source === undefined) source = sourceFrom(location.search, document.referrer, location.hostname)
}

/** Tells us someone opened a booking page, or chose a time on it (D-146). */
export const countVisit = (business: string, page: string | null, choseTime = false) => tell({ business, page, choseTime })

/** Tells us someone began answering a routing form (D-166). */
export const countFormStart = (business: string, page: string) => tell({ business, page, form: true })

/** Runs once the page is really looked at, so ones a browser loads ahead of time don't count. */
export function whenSeen(count: () => void) {
  const check = () => {
    if (document.visibilityState !== 'visible') return
    document.removeEventListener('visibilitychange', check)
    count()
  }
  document.addEventListener('visibilitychange', check)
  check()
  return () => document.removeEventListener('visibilitychange', check)
}

/** Counts a visit to a booking page. */
export function CountVisit({ business, page }: { business: string; page: string | null }) {
  useEffect(() => whenSeen(() => countVisit(business, page)), [business, page])
  return null
}

/** Counts a visit to our own home page, or the page for signing up (D-147). */
export function CountSiteVisit({ signUp = false }: { signUp?: boolean }) {
  useEffect(() => whenSeen(() => tell({ site: true, signUp })), [signUp])
  return null
}
