'use client'

import { useState } from 'react'
import { Minus, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { inputClass } from '@/components/ui/input'
import { MAX_TEAM_SEATS, TEAM } from '@/lib/billing/plans'
import { formatCents } from '@/lib/booking/policy'
import { cn } from '@/lib/utils'

// Choosing how many people a team is for: on the home page to see the price, and in Settings to buy it (D-086, D-125).

/** What was typed is kept, so a number can be cleared and typed again. `size` is always one that can be bought. */
export function useTeamSize(start: number, min: number) {
  const [text, setText] = useState(String(start))
  const typed = /^\d+$/.test(text.trim()) ? Number(text) : Number.NaN
  const valid = typed >= min && typed <= MAX_TEAM_SEATS
  return { text, setText, min, valid, size: valid ? typed : Math.min(MAX_TEAM_SEATS, Math.max(min, typed || min)) }
}

export function TeamSizeField({ team: { text, setText, min, valid, size }, ...input }: { team: ReturnType<typeof useTeamSize>; id: string; name?: string; 'aria-describedby'?: string }) {
  return (
    <div className="flex items-center gap-2">
      <Button type="button" variant="outline" size="icon" aria-label="One fewer person" disabled={size <= min} onClick={() => setText(String(size - 1))}><Minus /></Button>
      <input {...input} type="text" inputMode="numeric" autoComplete="off" value={text} aria-invalid={!valid && text.trim() !== ''}
        onChange={(ev) => setText(ev.target.value)} onBlur={() => setText(String(size))}
        className={cn(inputClass, 'w-16 px-2 text-center tabular-nums')} />
      <Button type="button" variant="outline" size="icon" aria-label="One more person" disabled={size >= MAX_TEAM_SEATS} onClick={() => setText(String(size + 1))}><Plus /></Button>
      <span className="text-muted-foreground text-sm">{size === 1 ? 'person' : 'people'}</span>
    </div>
  )
}

/** How a new team's price adds up. */
export function teamSplit(size: number) {
  const first = formatCents(TEAM.first.cents), extra = formatCents(TEAM.extra.cents)
  return size === 1 ? `${first} for the first person, then ${extra} for each one you add` : `${first} for the first person and ${extra} for ${size === 2 ? 'the second' : `each of the other ${size - 1}`}`
}
