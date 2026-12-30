'use client'

import { useEffect, useId, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Search } from 'lucide-react'
import { fieldClass } from '@/components/ui/input'
import { search, type Entry, type Found } from '@/help/search'
import { cn } from '@/lib/utils'

const href = (f: Found) => `/help/${f.name}${f.part ? `#${f.part.id}` : ''}`

// Fetched once, the first time someone goes to search, and kept while they read.
let index: Promise<Entry[]> | null = null
const load = () => (index ??= fetch('/help/index.json').then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<Entry[]> }).catch((e) => { index = null; throw e }))

/** Finds a guide as they type. Arrow keys choose, Enter opens, Escape closes, and / goes to it from anywhere on the page. */
export function SearchBox({ large = false, className }: { large?: boolean; className?: string }) {
  const id = useId()
  const router = useRouter()
  const box = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [asked, setAsked] = useState('')
  const [entries, setEntries] = useState<Entry[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [open, setOpen] = useState(false)
  const [at, setAt] = useState(0)

  const ready = () => { setFailed(false); load().then(setEntries, () => setFailed(true)) }
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest?.('input, textarea, select, [contenteditable]')) return
      e.preventDefault()
      input.current?.focus()
    }
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('keydown', press)
    document.addEventListener('pointerdown', away)
    return () => { document.removeEventListener('keydown', press); document.removeEventListener('pointerdown', away) }
  }, [])

  const typed = asked.trim()
  const found = entries && typed ? search(entries, typed) : []
  const shown = open && typed !== ''
  const current = found[Math.min(at, found.length - 1)]
  const option = (i: number) => `${id}-${i}`

  const key = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { if (shown) { e.preventDefault(); setOpen(false) } else setAsked('') }
    if (!shown || !found.length) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const next = (Math.min(at, found.length - 1) + (e.key === 'ArrowDown' ? 1 : -1) + found.length) % found.length; setAt(next); document.getElementById(option(next))?.scrollIntoView({ block: 'nearest' }) }
    if (e.key === 'Enter' && current) { e.preventDefault(); setOpen(false); router.push(href(current)) }
  }

  return (
    <div ref={box} role="search" className={cn('relative', className)} onBlur={(e) => { if (!box.current?.contains(e.relatedTarget)) setOpen(false) }}>
      <Search aria-hidden="true" className={cn('text-muted-foreground pointer-events-none absolute top-1/2 -translate-y-1/2', large ? 'left-4 size-5' : 'left-3 size-4')} />
      <input ref={input} type="search" role="combobox" aria-label="Search the guides" aria-expanded={shown} aria-controls={`${id}-list`} aria-autocomplete="list" aria-activedescendant={shown && current ? option(found.indexOf(current)) : undefined}
        placeholder={large ? 'Search, like “reschedule” or “refund”' : 'Search'} autoComplete="off" autoCapitalize="none" spellCheck={false} enterKeyHint="search" value={asked}
        onFocus={() => { ready(); setOpen(true) }} onChange={(e) => { setAsked(e.target.value); setOpen(true); setAt(0); if (failed) ready() }} onKeyDown={key}
        className={cn(fieldClass, 'focus-visible:border-ring focus-visible:ring-ring/30 focus-visible:ring-[3px] [&::-webkit-search-cancel-button]:hidden', large ? 'h-13 rounded-xl pr-4 pl-12 md:text-base' : 'h-(--h-control) pr-3 pl-9')} />
      <div className={cn('bg-popover text-popover-foreground absolute inset-x-0 top-full z-30 mt-2 overflow-hidden rounded-xl border shadow-lg', !shown && 'hidden', !large && 'lg:right-auto lg:w-96')}>
        <ul id={`${id}-list`} role="listbox" aria-label="Guides found" className={cn('max-h-[min(26rem,60svh)] overflow-y-auto p-1.5', !found.length && 'hidden')}>
          {found.map((f, i) => (
            <li key={f.name} id={option(i)} role="option" aria-selected={f === current}>
              <Link href={href(f)} tabIndex={-1} onClick={() => setOpen(false)} onMouseMove={() => setAt(i)} className={cn('grid gap-0.5 rounded-lg px-3 py-2.5 text-left', f === current && 'bg-accent')}>
                <span className="text-sm font-medium">{f.title}{f.part && <span className="text-muted-foreground font-normal"> › {f.part.heading}</span>}</span>
                <span className="text-muted-foreground line-clamp-1 text-xs">{f.description}</span>
              </Link>
            </li>
          ))}
        </ul>
        <div aria-live="polite" className={cn('text-muted-foreground px-4 text-sm', !found.length && 'py-4')}>
          {!shown ? null : failed ? 'Search didn’t load. Check your connection, or look through the sections instead.'
            : !entries ? 'Searching…'
            : found.length ? <span className="sr-only">{found.length === 1 ? '1 guide' : `${found.length} guides`}</span>
            : <>Nothing about “{typed}”. Try another word, or <Link href="/support" className="text-primary font-medium hover:underline">ask us</Link>.</>}
        </div>
      </div>
    </div>
  )
}
