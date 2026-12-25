'use client'

import * as React from 'react'
import { MINUTES_PER_DAY, formatClock, parseClock } from '@/lib/slots'
import { clockLabel, readTime } from '@/lib/time-input'
import { cn } from '@/lib/utils'
import { inputClass } from './input'
import { Popover, PopoverAnchor, PopoverContent } from './popover'

const STEP = 15

/**
 * A time, typed or picked from a list. `value` is "17:30", with "24:00" for midnight at the end of a day, and
 * `after` is set for the end of a range: it starts the list there. On a touch screen the list opens by itself.
 */
export function TimeField({ value, onChange, after, className, id, 'aria-label': label, 'aria-invalid': invalid }: { value: string; onChange: (value: string) => void; after?: string; className?: string; id?: string; 'aria-label'?: string; 'aria-invalid'?: boolean }) {
  const minutes = parseClock(value)
  const from = after === undefined ? undefined : (parseClock(after) ?? 0)
  const [typed, setTyped] = React.useState<string | null>(null)
  const [open, setOpen] = React.useState(false)
  const [active, setActive] = React.useState(-1)
  const listId = React.useId()
  const list = React.useRef<HTMLDivElement>(null)
  const input = React.useRef<HTMLInputElement>(null)

  const times = React.useMemo(() => {
    const first = from === undefined ? 0 : Math.floor(from / STEP) * STEP + STEP
    const out: number[] = []
    for (let t = first; from === undefined ? t < MINUTES_PER_DAY : t <= MINUTES_PER_DAY; t += STEP) out.push(t)
    return out
  }, [from])

  const show = () => {
    if (open) return
    const at = times.findIndex((t) => t >= (minutes ?? 540))
    setActive(at)
    setOpen(true)
  }
  // Stays in view when moving with the arrow keys.
  React.useEffect(() => {
    if (open) list.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [open, active])

  const choose = (t: number) => {
    onChange(formatClock(t))
    setTyped(null)
    setOpen(false)
  }
  const settle = () => {
    if (typed !== null) {
      const read = readTime(typed, from)
      if (read !== null) onChange(formatClock(read))
    }
    setTyped(null)
    setOpen(false)
  }
  const move = (by: number) => {
    if (!open) return show()
    setActive((i) => Math.min(times.length - 1, Math.max(0, i + by)))
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <input
          ref={input}
          id={id}
          type="text"
          role="combobox"
          autoComplete="off"
          aria-label={label}
          aria-invalid={invalid || undefined}
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-autocomplete="none"
          aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
          className={cn(inputClass, 'tabular-nums', className)}
          value={typed ?? (minutes === null ? '' : clockLabel(minutes))}
          onPointerDown={(e) => { e.currentTarget.inputMode = e.pointerType === 'touch' ? 'none' : 'text' }}
          onClick={show}
          onFocus={(e) => e.currentTarget.select()}
          onBlur={settle}
          onChange={(e) => {
            setTyped(e.target.value)
            const read = readTime(e.target.value, from)
            if (read !== null) setActive(times.findIndex((t) => t >= read))
            setOpen(true)
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              setTyped(null)
              move(e.key === 'ArrowDown' ? 1 : -1)
            } else if (e.key === 'Enter' && (open || typed !== null)) {
              e.preventDefault()
              if (typed === null && active >= 0) choose(times[active])
              else settle()
            } else if (e.key === 'Escape' && open) {
              e.preventDefault()
              setTyped(null)
              setOpen(false)
            }
          }}
        />
      </PopoverAnchor>
      <PopoverContent
        className="w-(--radix-popover-trigger-width) min-w-28 p-1"
        // The typing stays in the field, and the time it has now starts in the middle of the list.
        onOpenAutoFocus={(e) => {
          e.preventDefault()
          list.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'center' })
        }}
        onCloseAutoFocus={(e) => e.preventDefault()}
        onInteractOutside={(e) => { if (e.target === input.current) e.preventDefault() }}
      >
        <div ref={list} id={listId} role="listbox" aria-label={label ?? 'Times'} className="max-h-56 overflow-y-auto overscroll-contain">
          {times.map((t, i) => (
            <div
              key={t}
              id={`${listId}-${i}`}
              data-index={i}
              role="option"
              aria-selected={t === minutes}
              // Keeps the focus in the field, so choosing doesn't count as leaving it.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(t)}
              onMouseMove={() => setActive(i)}
              className={cn('cursor-pointer rounded-sm px-2 py-1.5 text-sm tabular-nums select-none pointer-coarse:py-2.5', i === active && 'bg-accent text-accent-foreground', t === minutes && 'font-semibold')}
            >
              {clockLabel(t)}
            </div>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}
