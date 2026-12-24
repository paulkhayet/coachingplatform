'use client'

import { useId, useState } from 'react'
import { Minus, Plus } from 'lucide-react'
import { SubmitButton } from '@/components/submit-button'
import { Button } from '@/components/ui/button'
import { MAX_TEAM_SEATS, TEAM, seatsCents } from '@/lib/billing/plans'
import { formatCents } from '@/lib/booking/policy'

const persons = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`

/** Choose how many people a team is for, see what that costs, and go to Stripe to pay (D-086). */
export function SeatsForm({ have, people, buy }: {
  /** Seats they already have; 0 on the free plan. */
  have: number
  /** People on the team now. */
  people: number
  buy: (form: FormData) => Promise<void>
}) {
  const id = useId()
  const min = Math.max(have + 1, people)
  // Kept as typed, so a number can be cleared and typed again. Most teams are more than the owner: start at two.
  const [text, setText] = useState(String(Math.max(min, 2)))
  const typed = /^\d+$/.test(text.trim()) ? Number(text) : Number.NaN
  const valid = typed >= min && typed <= MAX_TEAM_SEATS
  const size = valid ? typed : Math.min(MAX_TEAM_SEATS, Math.max(min, typed || min))
  const adding = size - have
  const extra = adding - (have ? 0 : 1)
  const total = formatCents(seatsCents(have, size))
  return (
    <form action={buy} className="grid gap-4">
      <div className="grid gap-1.5">
        <label htmlFor={id} className="text-sm font-medium">{have ? 'New team size' : 'Team size'}</label>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="icon-sm" aria-label="One fewer person" disabled={size <= min} onClick={() => setText(String(size - 1))}><Minus /></Button>
          <input id={id} name="seats" type="text" inputMode="numeric" autoComplete="off" value={text} aria-invalid={!valid} aria-describedby={`${id}-hint`}
            onChange={(ev) => setText(ev.target.value)} onBlur={() => setText(String(size))}
            className="border-input dark:bg-input/30 focus-visible:border-ring focus-visible:ring-ring/50 h-8 w-20 rounded-md border bg-transparent px-2 text-center text-sm tabular-nums shadow-xs outline-none focus-visible:ring-[3px]" />
          <Button type="button" variant="outline" size="icon-sm" aria-label="One more person" disabled={size >= MAX_TEAM_SEATS} onClick={() => setText(String(size + 1))}><Plus /></Button>
          <span className="text-muted-foreground text-sm">{size === 1 ? 'person' : 'people'}, counting you</span>
        </div>
        <p id={`${id}-hint`} className="text-muted-foreground text-xs">
          {have ? `You have ${have} ${have === 1 ? 'seat' : 'seats'} now.` : people > 1 ? `You have ${persons(people)} on your team now.` : 'You can add more people later.'} Guests never need a seat.
        </p>
      </div>
      <p className="text-sm" aria-live="polite">
        <span className="text-lg font-semibold tabular-nums">{total}</span> <span className="text-muted-foreground">once
          {have ? (extra === 1 ? ', for one more person' : `, for ${extra} more people at ${formatCents(TEAM.extra.cents)} each`) : extra ? `: ${formatCents(TEAM.first.cents)} for the first person and ${formatCents(TEAM.extra.cents)} for ${extra === 1 ? 'the second' : `each of the other ${extra}`}` : ', for one person'}.</span>
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton disabled={!valid} pendingLabel="Opening checkout…">{have ? `Add ${adding} ${adding === 1 ? 'seat' : 'seats'}` : `Get ${TEAM.name}`} for {total}</SubmitButton>
        <span className="text-muted-foreground text-xs">You’ll pay by card on Stripe’s page.</span>
      </div>
    </form>
  )
}
