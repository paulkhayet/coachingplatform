import Link from 'next/link'
import { PLAN_PATH } from '@/lib/settings-paths'

/** What the free plan has no room for, and which event type to turn off instead (D-129). */
export function LimitText({ titles, plan, owner }: { titles: string[]; plan: string; owner: boolean }) {
  return (
    <>
      Free includes one active event type, and {titles.length === 1 ? <>“{titles[0]}” is already on</> : `${titles.length} are already on`}. To use this one, turn {titles.length === 1 ? 'that one' : 'those'} off in{' '}
      <Link href="/app/booking-pages" className="font-medium underline underline-offset-2">Event types</Link>, or {owner ? <Link href={PLAN_PATH} className="font-medium underline underline-offset-2">get {plan}</Link> : `ask the business owner to get ${plan}`}.
    </>
  )
}
