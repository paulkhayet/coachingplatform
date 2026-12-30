'use client'

import { useEffect, useRef } from 'react'

/** Scrolls a row sideways, if it has to, so that whichever link is the current one can be seen. */
export function KeepInView({ children }: { children: React.ReactNode }) {
  const wrap = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const row = wrap.current?.firstElementChild
    const current = row?.querySelector<HTMLElement>('[aria-current]')
    if (row && current && row.scrollWidth > row.clientWidth) row.scrollLeft = current.offsetLeft - (row.clientWidth - current.offsetWidth) / 2
  })
  return <div ref={wrap} className="contents">{children}</div>
}
