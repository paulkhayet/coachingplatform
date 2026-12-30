import type { Destination } from '@/db/schema'
import type { RouteTarget, RoutingForm } from '@/lib/booking/routing-forms'

/** What a form can't do any more, because an event type is off or gone, or someone stopped taking bookings for one. */
export function brokenRoutes(form: Pick<RoutingForm, 'rules' | 'fallback'>, targets: RouteTarget[]): string[] {
  const problem = (to: Destination, where: string, instead: string) => {
    if (to.kind !== 'page') return []
    const page = targets.find((t) => t.id === to.pageId)
    if (!page) return [`${where} sends guests to an event type that’s gone, so they go to ${instead}.`]
    if (!page.active) return [`${where} sends guests to “${page.title}”, which is turned off, so they go to ${instead}.`]
    if (to.hostId && !page.hosts.some((h) => h.id === to.hostId)) return [`${where} sends guests to someone who doesn’t take bookings for “${page.title}” any more, so they get whoever’s free.`]
    return []
  }
  return [
    ...form.rules.flatMap((r, i) => problem(r.to, `Rule ${i + 1}`, 'the same place as everyone else')),
    ...problem(form.fallback, 'The last step', 'your booking page'),
  ]
}
