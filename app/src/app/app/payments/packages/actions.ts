'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { upgradeMessage } from '@/lib/billing/plans'
import { workspacePlan } from '@/lib/billing/server'
import { justOne } from '@/lib/booking/hosting'
import { parseDollars } from '@/lib/booking/money'
import { changePackage, makePackage, type Offer } from '@/lib/booking/offers'
import { MAX_SESSIONS } from '@/lib/booking/sessions-left'
import { MAX_LOOKAHEAD_DAYS } from '@/lib/booking/when'
import { canAssignHosts } from '@/lib/roles'
import { fieldErrors, type FieldErrors } from '@/lib/validation'
import type { Workspace } from '@/lib/workspace'
import { coachOptions } from '@/app/app/booking-pages/hosts'
import { planErrors, read, readHosts, settings, type BookingPageState } from '@/app/app/booking-pages/save'
import { MOST_CENTS, NOT_YOURS, myOffer, seller, tooMany } from '../offers'

// Packages (D-172). Only the server can write them, so each of these checks who's asking first.

const PATH = '/app/payments/packages'

const COUNT = `Use a whole number from 1 to ${MAX_SESSIONS}`
const PRICE = 'Enter a price from $0.50 to $50,000, like 360'
const aboutSchema = z.object({
  packageName: z.string().trim().min(1, 'Give it a name').max(80, 'Use at most 80 characters'),
  packageSessions: z.string().trim().min(1, COUNT).transform(Number).pipe(z.number(COUNT).int(COUNT).min(1, COUNT).max(MAX_SESSIONS, COUNT)),
  packagePrice: z.string().transform((s) => parseDollars(s) ?? Number.NaN).pipe(z.number(PRICE).min(50, PRICE).max(MOST_CENTS, PRICE)),
})

async function readForm(workspace: Workspace, formData: FormData, before?: NonNullable<Offer['page']>) {
  const { business, membership } = workspace
  // The form has none of these: a session is for whoever bought the package, and it's paid for already.
  formData.set('slug', 'package')
  formData.set('price', '')
  formData.set('refundCutoffHours', '24')
  for (const name of ['groupEvent', 'listed', 'active']) formData.delete(name)
  const page = read(formData)
  const hosts = await readHosts(formData, canAssignHosts(membership.role) ? { options: await coachOptions(business.id) } : null, { guestsChoose: false })
  const about = aboutSchema.safeParse(Object.fromEntries(['packageName', 'packageSessions', 'packagePrice'].map((n) => [n, String(formData.get(n) ?? '')])))
  const errors: FieldErrors = { ...(about.success ? {} : fieldErrors(about.error)), ...page.errors, ...(hosts.error ? { host: hosts.error } : {}) }
  if (page.data && page.data.windowDays > MAX_LOOKAHEAD_DAYS) errors.windowDays = `Use at most ${MAX_LOOKAHEAD_DAYS} days`
  if (page.data) Object.assign(errors, (await planErrors(workspace, page.data, before?.id, hosts.host)).errors)
  if (!about.success || !page.data || Object.keys(errors).length) return { wrong: { errors, values: { ...page.values, ...hosts.values } } }

  const { slug: _slug, places: _places, unlisted: _unlisted, ...rest } = settings(page.data, before?.emails)
  return {
    about: { title: about.data.packageName, sessions: about.data.packageSessions, priceCents: about.data.packagePrice },
    settings: { ...rest, priceCents: null, lengths: rest.lengths.map((l) => ({ ...l, priceCents: null })) },
    host: hosts.host,
  }
}

export async function createPackage(_prev: BookingPageState, formData: FormData): Promise<BookingPageState> {
  const workspace = await seller()
  if (!workspace) return { message: NOT_YOURS }
  const { user, business, membership } = workspace
  const { limits, personal } = await workspacePlan(business.id)
  if (!limits.selling) return { message: upgradeMessage('selling', personal) }
  const { wrong, about, settings, host } = await readForm(workspace, formData)
  if (wrong) return wrong
  if (await tooMany(business.id)) return { message: 'You have as many packages and payment links as an account can have. Delete some you don’t use.' }
  const id = await makePackage(business.id, user.id, about, settings, host ?? justOne(membership.id))
  revalidatePath(PATH)
  redirect(`${PATH}/${id}?made=1`)
}

export async function updatePackage(id: string, _prev: BookingPageState, formData: FormData): Promise<BookingPageState> {
  const found = await myOffer(id)
  if (!found?.offer.page || !found.offer.bookingPageId) return { message: 'You can’t change this package any more. Refresh the page.' }
  const { wrong, about, settings, host } = await readForm(found, formData, found.offer.page)
  if (wrong) return wrong
  const own = found.offer.page.hostMembershipId === found.membership.id ? justOne(found.membership.id) : undefined
  await changePackage({ id: found.offer.id, businessId: found.offer.businessId, bookingPageId: found.offer.bookingPageId }, about, settings, host ?? own)
  revalidatePath(PATH, 'layout')
  redirect(`${PATH}/${id}?saved=1`)
}
