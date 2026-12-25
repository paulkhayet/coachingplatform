'use client'

import { useEffect, useRef } from 'react'

/** A week that's wider than a phone, opened on the day that was asked for instead of on Sunday. */
export function ScrollToDay({ day, className, children }: { /** The day's place in the week, from 0. */ day: number; className?: string; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = box.current
    const column = el?.querySelector<HTMLElement>(`[data-day="${day}"]`)
    // The hours stay in view on the left, so the day starts after them.
    if (el && column) el.scrollLeft = column.offsetLeft - (el.querySelector<HTMLElement>('[data-hours]')?.offsetWidth ?? 0)
  }, [day])
  return <div ref={box} className={className}>{children}</div>
}
