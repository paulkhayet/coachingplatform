import { CirclePause } from 'lucide-react'
import { switchBusiness } from '@/app/app/switch-actions'
import { GuestCard, StatusHeader } from '@/components/booking/guest-frame'
import { Button } from '@/components/ui/button'

/** What the people who run an event type see at its link while it's off (D-129). Guests get "We can't find that page". */
export function TurnedOff({ page }: { page: { id: string; title: string; businessId: string } }) {
  return (
    <GuestCard>
      <StatusHeader icon={CirclePause} title={`“${page.title}” is turned off`}>Guests who open this link are told the page can’t be found. Turn it on, and they can book it here. You’re seeing this because you’re signed in.</StatusHeader>
      <form action={switchBusiness} className="justify-self-center">
        <input type="hidden" name="businessId" value={page.businessId} />
        <input type="hidden" name="eventType" value={page.id} />
        <Button type="submit">Open event type</Button>
      </form>
    </GuestCard>
  )
}
