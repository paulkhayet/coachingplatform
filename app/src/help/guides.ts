import { planLimits, type PlanLimits } from '@/lib/billing/plans'
import { HELP_PATH } from '@/lib/settings-paths'
import { account } from './account'
import { availability } from './availability'
import { bookings } from './bookings'
import { emails } from './emails'
import { eventTypes } from './event-types'
import { gettingStarted } from './getting-started'
import { guests } from './guests'
import { otherWays } from './other-ways'
import { payments } from './payments'
import { teams } from './teams'

// The documentation (D-186). This one list makes its home page, side menu, search, previous and next, and the sitemap.

type YesOrNo = { [K in keyof PlanLimits]: PlanLimits[K] extends boolean ? K : never }[keyof PlanLimits]

export type Guide = {
  /** Its address is /help/<name>. Other sites may link to it, so keep it. */
  name: string
  title: string
  /** One line: what it's for. Also what search engines show. */
  description: string
  /** Other words people look for it by. */
  words?: string
  /** What an account needs for it. Without this, it's on every plan. */
  needs?: YesOrNo | 'team'
  /** About choosing or leaving the product, so naming a plan would say the wrong thing. */
  general?: boolean
  /** Other guides worth reading next, by name. */
  related?: string[]
  /** Written the way text.ts says. Zoom and webhooks have pages of their own instead, and say here what search should know. */
  body: string
  own?: boolean
}

export type Section = { id: string; title: string; about: string; /** For guests rather than the people who use the app. */ guests?: boolean; /** About the product as a whole, so naming a plan would only confuse. */ general?: boolean; guides: Guide[] }

export const SECTIONS: Section[] = [gettingStarted, guests, eventTypes, availability, bookings, emails, otherWays, payments, teams, account]

export { HELP_PATH }
export const guidePath = (name: string) => `${HELP_PATH}/${name}`

export const GUIDES: (Guide & { section: Section })[] = SECTIONS.flatMap((section) => section.guides.map((g) => ({ ...g, section })))

export const findGuide = (name: string) => GUIDES.find((g) => g.name === name)

/** The ones before and after it. */
export function around(name: string) {
  const i = GUIDES.findIndex((g) => g.name === name)
  return { before: GUIDES[i - 1], after: GUIDES[i + 1] }
}

/** Which plans have it, from what the plans really allow. Null where there's nothing to say: guests have no plan. */
export function plansFor({ needs, general, section }: Pick<Guide, 'needs' | 'general'> & { section: Section }): string | null {
  if (general || section.guests || section.general) return null
  if (needs === 'team') return 'Team'
  return needs && !planLimits('free')[needs] ? 'Pro and Team' : 'Every plan'
}
