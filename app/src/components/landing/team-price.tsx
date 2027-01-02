'use client'

import { useId } from 'react'
import { TeamSizeField, teamSplit, useTeamSize } from '@/components/team-size'
import { seatsCents } from '@/lib/billing/plans'
import { formatCents } from '@/lib/booking/policy'
import { PlanPrice } from './plan-price'

/** What Team costs for as many people as they have (D-125). It starts with an example, which shows without a script too. The number goes along to pay for it (D-190). */
export function TeamPrice({ start }: { start: number }) {
  const id = useId()
  const team = useTeamSize(start, 1)
  return (
    <>
      <div aria-live="polite"><PlanPrice price={formatCents(seatsCents(0, team.size))} unit={`once, for ${team.size} ${team.size === 1 ? 'person' : 'people'}`} /></div>
      <div className="mt-1 grid gap-1.5">
        <label htmlFor={id} className="text-sm font-medium">How many people, counting you?</label>
        <TeamSizeField id={id} name="team" team={team} aria-describedby={`${id}-split`} />
      </div>
      <p id={`${id}-split`} className="text-muted-foreground text-sm leading-[1.7] text-pretty">{teamSplit(team.size)}.</p>
    </>
  )
}
