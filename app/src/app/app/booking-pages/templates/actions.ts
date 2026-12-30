'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { upgradeMessage } from '@/lib/billing/plans'
import { workspacePlan } from '@/lib/billing/server'
import type { AutoEmail } from '@/lib/booking/auto-emails'
import { isPart } from '@/lib/booking/template-parts'
import { deleteTemplate, saveTemplate } from '@/lib/booking/templates'
import { canAssignHosts } from '@/lib/roles'
import { requireWorkspace } from '@/lib/workspace'
import { templateOf } from './data'
import { read, settings, type BookingPageState } from '../save'

const NOT_ALLOWED = 'Only owners and administrators can change templates.'
const ids = (formData: FormData, name: string) => z.array(z.uuid()).max(1000).catch([]).parse(formData.getAll(name))

/** Makes a template, or with an `id` changes it and every copy of it (D-157). */
export async function putTemplate(id: string | null, _prev: BookingPageState, formData: FormData): Promise<BookingPageState> {
  const { user, business, membership } = await requireWorkspace()
  const { values, errors, data } = read(formData)
  if (business.kind === 'personal' || !canAssignHosts(membership.role)) return { message: NOT_ALLOWED, values }
  const canGive = (await workspacePlan(business.id)).plan === 'team'
  if (!canGive && !id) return { message: upgradeMessage('templates', false), values }
  if (!data) return { errors, values }
  const { slug, ...rest } = settings(data, id ? ((await templateOf(business.id, id))?.settings.emails as AutoEmail[] | undefined) : undefined)
  const saved = await saveTemplate({ id: business.id, canGive }, {
    settings: rest, slug, locked: formData.getAll('locked').filter(isPart),
    everyone: formData.get('everyone') === 'on', people: ids(formData, 'people'), groups: ids(formData, 'groups'),
  }, { id: id ?? undefined, by: user.id }).catch((error) => {
    console.error('saveTemplate', error)
    return undefined
  })
  if (saved === null) return { message: 'This template isn’t here any more.', values }
  if (!saved) return { message: 'We couldn’t save this. Try again in a moment.', values }
  revalidatePath('/app/booking-pages', 'layout')
  redirect(`/app/booking-pages/templates/${saved}?${id ? 'saved' : 'made'}=1`)
}

/** The event types people got from it stay, as their own. */
export async function removeTemplate(id: string): Promise<{ message: string }> {
  const { business, membership } = await requireWorkspace()
  if (!canAssignHosts(membership.role) || !z.uuid().safeParse(id).success) return { message: NOT_ALLOWED }
  if (!(await deleteTemplate(business.id, id))) return { message: 'This template isn’t here any more.' }
  revalidatePath('/app/booking-pages', 'layout')
  redirect('/app/booking-pages/templates?gone=1')
}
