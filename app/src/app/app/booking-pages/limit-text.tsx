import Link from 'next/link'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { PLAN_PATH } from '@/lib/settings-paths'

const link = 'font-medium underline underline-offset-2'

/** What the free plan has no room for, and which event type goes off instead (D-129, D-130). */
export function LimitText({ titles, swaps, plan, owner }: { titles: string[]; /** Turning this one on turns the other off by itself. */ swaps: boolean; plan: string; owner: boolean }) {
  const upgrade = owner ? <Link href={PLAN_PATH} className={link}>get {plan}</Link> : `ask the business owner to get ${plan}`
  if (swaps) return <>Free includes one active event type, so turning this one on will turn “{titles[0]}” off. To have both on, {upgrade}.</>
  return (
    <>
      Free includes one active event type, and {titles.length === 1 ? <>“{titles[0]}” is already on</> : `${titles.length} are already on`}. To use this one, turn {titles.length === 1 ? 'that one' : 'those'} off in{' '}
      <Link href="/app/booking-pages" className={link}>Event types</Link>, or {upgrade}.
    </>
  )
}

/** Turning one on has just turned another off (D-130). Its link may already be out there, so this can't be missed. */
export function SwappedOff({ off, on }: { off: string; on: string }) {
  return (
    <Alert variant="warning">
      <AlertTitle>“{off}” is now turned off</AlertTitle>
      <AlertDescription><p>You turned on “{on}”, and Free includes one active event type. Guests can’t book “{off}” until you turn it back on. Bookings you already have aren’t affected.</p></AlertDescription>
    </Alert>
  )
}
