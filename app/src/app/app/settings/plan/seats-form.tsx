'use client'

import { useId } from 'react'
import { SubmitButton } from '@/components/submit-button'
import { TeamSizeField, teamSplit, useTeamSize } from '@/components/team-size'
import { MIN_UPGRADE_SIZE, TEAM, seatsCents } from '@/lib/billing/plans'
import { formatCents } from '@/lib/booking/policy'

const persons = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`

/** Choose how many people a team is for, see what that costs, and go to Stripe to pay (D-086). */
export function SeatsForm({ have, people, buy, upgrade = false, size: asked, children }: {
  /** Seats they already have; 0 on the free plan. Pro counts as one when upgrading. */
  have: number
  /** People on the team now. */
  people: number
  buy: (form: FormData) => Promise<void>
  /** For a personal account becoming a team's (D-133). */
  upgrade?: boolean
  /** How many people they chose on the home page, if they came from there (D-190). */
  size?: number | null
  /** Fields that go above the team size. */
  children?: React.ReactNode
}) {
  const id = useId()
  const min = upgrade ? MIN_UPGRADE_SIZE : Math.max(have + 1, people)
  // Most teams are more than the owner: start at two.
  const team = useTeamSize(Math.max(min, asked ?? 2), min)
  const { size, valid } = team
  const adding = size - have
  const total = formatCents(seatsCents(have, size))
  return (
    <form action={buy} className="grid grid-cols-1 gap-4">
      {children}
      <div className="grid gap-1.5">
        <label htmlFor={id} className="text-sm font-medium">{have && !upgrade ? 'New team size' : 'Team size'}, counting you</label>
        <TeamSizeField id={id} name="seats" team={team} aria-describedby={`${id}-hint`} />
        <p id={`${id}-hint`} className="text-muted-foreground text-xs">
          {have && !upgrade ? `You have ${have} ${have === 1 ? 'seat' : 'seats'} now.` : people > 1 ? `You have ${persons(people)} on your team now.` : 'You can add more people later.'} Guests never need a seat.
        </p>
      </div>
      <p className="text-sm" aria-live="polite">
        <span className="text-lg font-semibold tabular-nums">{total}</span> <span className="text-muted-foreground">once
          {have ? (adding === 1 ? ', for one more person' : `, for ${adding} more people at ${formatCents(TEAM.extra.cents)} each`) : size > 1 ? `: ${teamSplit(size)}` : ', for one person'}.</span>
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton disabled={!valid} pendingLabel="Opening checkout…">{upgrade ? 'Upgrade' : have ? `Add ${adding} ${adding === 1 ? 'seat' : 'seats'}` : `Get ${TEAM.name}`} for {total}</SubmitButton>
        <span className="text-muted-foreground text-xs">You’ll pay by card on Stripe’s page.</span>
      </div>
    </form>
  )
}
