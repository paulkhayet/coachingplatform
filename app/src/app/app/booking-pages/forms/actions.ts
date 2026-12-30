'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { upgradeMessage } from '@/lib/billing/plans'
import { workspacePlan } from '@/lib/billing/server'
import { routingErrors, routingFormSchema } from '@/lib/booking/routing'
import { deleteForm, saveForm } from '@/lib/booking/routing-forms'
import { canAssignHosts } from '@/lib/roles'
import { requireWorkspace } from '@/lib/workspace'

export interface RoutingFormState {
  ok?: boolean
  message?: string
  /** By field, or `rule-0` for the first rule. */
  errors?: Record<string, string>
}

const NOT_ALLOWED = 'Only owners and administrators can change routing forms.'
const GONE = 'This form isn’t here any more.'

/** Makes a form, or with an `id` changes it (D-165). */
export async function putForm(id: string | null, _prev: RoutingFormState, formData: FormData): Promise<RoutingFormState> {
  const { user, business, membership } = await requireWorkspace()
  if (business.kind === 'personal' || !canAssignHosts(membership.role)) return { message: NOT_ALLOWED }
  if (id !== null && !z.uuid().safeParse(id).success) return { message: GONE }
  // Forms made before a downgrade keep working and can be changed, like groups.
  if (!id && (await workspacePlan(business.id)).plan !== 'team') return { message: upgradeMessage('routing', false) }
  let given: unknown
  try {
    given = JSON.parse(String(formData.get('form') ?? ''))
  } catch {
    return { message: 'We couldn’t read this form. Reload the page, then try again.' }
  }
  const parsed = routingFormSchema.safeParse(given)
  if (!parsed.success) return { errors: routingErrors(parsed.error), message: 'Something still needs your attention above.' }
  let saved: Awaited<ReturnType<typeof saveForm>>
  try {
    saved = await saveForm(business.id, parsed.data, { id: id ?? undefined, by: user.id })
  } catch (error) {
    const { code } = (error as { cause?: { code?: string } }).cause ?? {}
    if (code === '23505') return { errors: { slug: 'Another form, event type or group has that link. Try another.' }, message: 'Something still needs your attention above.' }
    console.error('saveForm', error)
    return { message: 'We couldn’t save this. Try again in a moment.' }
  }
  if (saved === null) return { message: GONE }
  if (saved === false) return { message: 'One of the event types or people you chose has just changed. Reload the page, then try again.' }
  revalidatePath('/app/booking-pages', 'layout')
  if (id) return { ok: true, message: 'Saved.' }
  redirect(`/app/booking-pages/forms/${saved}?made=1`)
}

export async function removeForm(id: string): Promise<{ message: string }> {
  const { business, membership } = await requireWorkspace()
  if (!canAssignHosts(membership.role) || !z.uuid().safeParse(id).success) return { message: NOT_ALLOWED }
  if (!(await deleteForm(business.id, id))) return { message: GONE }
  revalidatePath('/app/booking-pages', 'layout')
  redirect('/app/booking-pages/forms?gone=1')
}
