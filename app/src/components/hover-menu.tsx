'use client'

import { useEffect, useId, useRef, useState } from 'react'
import Link from 'next/link'
import { ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'

const OPENS_AFTER = 80
/** Long enough to cut a corner on the way down to it. */
const CLOSES_AFTER = 180

/**
 * A link in the top menu that shows what's inside when a mouse rests on it (D-189). The link works by itself, and the
 * arrow beside it opens the same thing for a keyboard or a finger. It opens from the right edge of the nearest
 * `relative` parent, which is the whole menu, so it never runs off the side.
 */
export function HoverMenu({ label, href, current = false, className, children }: { label: string; href: string; /** You're on it, or in it. */ current?: boolean; className?: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const arrow = useRef<HTMLButtonElement>(null)
  const timer = useRef<number | undefined>(undefined)
  const hovering = useRef(false)
  const id = useId()

  const set = (next: boolean, after = 0) => {
    window.clearTimeout(timer.current)
    if (after) timer.current = window.setTimeout(() => setOpen(next), after)
    else setOpen(next)
  }
  useEffect(() => () => window.clearTimeout(timer.current), [])

  useEffect(() => {
    if (!open) return
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (box.current?.querySelector('[data-panel]')?.contains(document.activeElement)) arrow.current?.focus()
      setOpen(false)
    }
    const press = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('keydown', key)
    document.addEventListener('pointerdown', press)
    return () => {
      document.removeEventListener('keydown', key)
      document.removeEventListener('pointerdown', press)
    }
  }, [open])

  return (
    <div
      ref={box}
      className={className}
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') { hovering.current = true; set(true, OPENS_AFTER) } }}
      onPointerLeave={(e) => { if (e.pointerType === 'mouse') { hovering.current = false; set(false, CLOSES_AFTER) } }}
      onBlur={(e) => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) set(false) }}
    >
      <div className={cn('hover:bg-muted flex h-(--h-control) items-center rounded-md text-sm font-medium transition-colors', open && 'bg-muted', current || open ? 'text-foreground' : 'text-muted-foreground hover:text-foreground')}>
        <Link href={href} onClick={() => set(false)} className="focus-ring flex h-full items-center rounded-md pr-1 pl-3 lg:pl-4">{label}</Link>
        {/* A mouse has already opened it by the time it clicks, so a click mustn't close it again. */}
        <button ref={arrow} type="button" aria-label={`${label} sections`} aria-expanded={open} aria-controls={id} onClick={() => set(hovering.current || !open)} className="focus-ring flex h-full items-center rounded-md pr-2 pl-1 lg:pr-3">
          <ChevronDown aria-hidden="true" className={cn('size-4 transition-transform', open && 'rotate-180')} />
        </button>
      </div>
      {/* The space above the panel is part of it, so the mouse can cross it. */}
      <div id={id} data-panel hidden={!open} onClick={(e) => { if ((e.target as Element).closest('a')) set(false) }} className="animate-in fade-in-0 slide-in-from-top-1 absolute top-full right-0 z-30 w-[min(43rem,calc(100vw-4rem))] pt-3 duration-150">
        <div className="bg-popover text-popover-foreground overflow-hidden rounded-xl border shadow-lg">{children}</div>
      </div>
    </div>
  )
}
