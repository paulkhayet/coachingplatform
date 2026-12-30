import 'server-only'
import { periodFor, rangeFrom } from '@/lib/booking/analytics-view'
import { formOf } from '@/lib/booking/routing-forms'
import { canAssignHosts } from '@/lib/roles'
import { requireWorkspace } from '@/lib/workspace'

/** The form someone wants the results of, and how far back. Null unless they run the business it belongs to. */
export async function resultsScope(id: string, asked: unknown) {
  const { business, membership } = await requireWorkspace()
  if (!canAssignHosts(membership.role) || !/^[0-9a-f-]{36}$/.test(id)) return null
  const form = await formOf(business.id, id)
  const range = rangeFrom(asked)
  return form && { business, form, range, period: periodFor(range, new Date(), business.timezone) }
}
