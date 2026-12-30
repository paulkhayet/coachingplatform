'use server'

import { randomUUID } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { upgradeMessage } from '@/lib/billing/plans'
import { workspacePlan } from '@/lib/billing/server'
import { googleAnalyticsId, metaPixelId } from '@/lib/booking/measure'
import { parseColor } from '@/lib/brand-color'
import { linkProblem } from '@/lib/booking/link-check'
import { BUSINESS_LOGOS, MAX_LOGO_BYTES } from '@/lib/business-logo'
import { profilePhotoType } from '@/lib/profile-photo'
import { createClient } from '@/lib/supabase/server'
import { requireWorkspace } from '@/lib/workspace'
import { canManageTeam } from '@/lib/roles'
import { weeklyHoursSchema } from '@/lib/slots'
import { z } from 'zod'

export interface OpeningHoursState {
  ok?: boolean
  message?: string
}

export async function saveBusinessName(businessId: string, _state: OpeningHoursState, form: FormData): Promise<OpeningHoursState> {
  const { membership, business } = await requireWorkspace()
  if (business.id !== businessId) return { message: 'You switched businesses. Reopen these settings.' }
  if (!canManageTeam(membership.role)) return { message: 'Only the owner can change the business name.' }
  const name = z.string().trim().min(2).max(80).safeParse(form.get('name'))
  if (!name.success) return { message: 'Enter a business name of 2 to 80 characters.' }
  const supabase = await createClient()
  const { data, error } = await supabase.from('businesses').update({ name: name.data }).eq('id', businessId).select('id')
  if (error || !data?.length) return { message: 'We couldn’t save the business name. Try again.' }
  revalidatePath('/app', 'layout')
  return { ok: true, message: 'Business name saved.' }
}

/** Changes the booking link (D-077). The old one forwards to it (D-099). */
export async function saveBookingLink(businessId: string, _state: OpeningHoursState, form: FormData): Promise<OpeningHoursState> {
  const { membership, business } = await requireWorkspace()
  if (business.id !== businessId) return { message: 'You switched accounts. Reopen these settings.' }
  if (!canManageTeam(membership.role)) return { message: 'Only the owner can change the booking link.' }
  const slug = String(form.get('slug') ?? '').trim().toLowerCase()
  if (slug === business.slug) return { ok: true, message: 'That’s already your link.' }
  const problem = await linkProblem(slug, businessId)
  if (problem) return { message: problem }
  const supabase = await createClient()
  const { data, error } = await supabase.from('businesses').update({ slug }).eq('id', businessId).select('id')
  if (error?.code === '23505') return { message: 'That link was just taken. Try another.' }
  if (error || !data?.length) return { message: 'We couldn’t save your link. Try again.' }
  revalidatePath('/', 'layout')
  return { ok: true, message: 'Your new link works now.' }
}

/** The owner sets when the business takes bookings, for everyone (D-059). Blank = no limit. */
export async function saveOpeningHours(_prev: OpeningHoursState, formData: FormData): Promise<OpeningHoursState> {
  const { membership, business } = await requireWorkspace()
  if (!canManageTeam(membership.role)) return { message: 'Only the owner can change opening hours.' }
  let hours: ReturnType<typeof weeklyHoursSchema.parse> | null = null
  if (formData.get('mode') === 'some') {
    let raw: unknown
    try {
      raw = JSON.parse(String(formData.get('weekly') ?? '[]'))
    } catch {
      return { message: 'Something went wrong reading the hours. Try again.' }
    }
    const parsed = weeklyHoursSchema.safeParse(raw)
    if (!parsed.success) return { message: parsed.error.issues[0]?.message ?? 'Check the hours.' }
    if (parsed.data.length === 0) return { message: 'Choose at least one block of time, or choose no limit.' }
    hours = parsed.data.sort((a, b) => a.day - b.day || a.start - b.start)
  }
  // Row-level security only lets owners update the business.
  const supabase = await createClient()
  const { data, error } = await supabase.from('businesses').update({ opening_hours: hours }).eq('id', business.id).select('id')
  if (error || !data?.length) return { message: 'We couldn’t save the opening hours. Try again in a moment.' }
  revalidatePath('/app/settings/business')
  revalidatePath('/app/availability')
  return { ok: true, message: 'Opening hours saved.' }
}

const profileSchema = z.object({
  about: z.string().trim().max(600, 'Keep the description to 600 characters.'),
  websiteUrl: z.string().trim().max(200, 'Use a shorter web address.')
    .transform((v) => (v && !/^https?:\/\//i.test(v) ? `https://${v}` : v))
    .refine((v) => !v || z.url({ protocol: /^https?$/ }).safeParse(v).success, 'Enter a web address like https://example.com.'),
  contactEmail: z.string().trim().max(254).refine((v) => !v || z.email().safeParse(v).success, 'Enter a valid email address.'),
})

/** Public profile shown on booking pages (D-071). Blank fields are cleared. */
export async function saveBusinessProfile(businessId: string, _state: OpeningHoursState, form: FormData): Promise<OpeningHoursState> {
  const { membership, business } = await requireWorkspace()
  if (business.id !== businessId) return { message: 'You switched businesses. Reopen these settings.' }
  if (!canManageTeam(membership.role)) return { message: 'Only the owner can change the business profile.' }
  const parsed = profileSchema.safeParse({ about: form.get('about') ?? '', websiteUrl: form.get('websiteUrl') ?? '', contactEmail: form.get('contactEmail') ?? '' })
  if (!parsed.success) return { message: parsed.error.issues[0]?.message ?? 'Check the profile details.' }
  const supabase = await createClient()
  const { data, error } = await supabase.from('businesses')
    .update({ about: parsed.data.about || null, website_url: parsed.data.websiteUrl || null, contact_email: parsed.data.contactEmail || null })
    .eq('id', businessId).select('id')
  if (error || !data?.length) return { message: 'We couldn’t save these details. Try again.' }
  // On Profile for a person, in Business settings for a business.
  revalidatePath('/app/settings', 'layout')
  revalidatePath('/b', 'layout')
  revalidatePath('/[business]', 'layout')
  return { ok: true, message: 'Profile saved.' }
}

/** The color of the public pages, embeds and guest emails (D-108). Blank goes back to ours. */
export async function saveBrandColor(businessId: string, _state: OpeningHoursState, form: FormData): Promise<OpeningHoursState> {
  const { membership, business } = await requireWorkspace()
  if (business.id !== businessId) return { message: 'You switched accounts. Reopen these settings.' }
  if (!canManageTeam(membership.role)) return { message: 'Only the owner can change the color.' }
  const typed = String(form.get('color') ?? '').trim()
  const color = typed ? parseColor(typed) : null
  if (typed && !color) return { message: 'Enter a color like #0f766e, or pick one.' }
  if (color) {
    const { limits, personal } = await workspacePlan(businessId)
    if (!limits.brandColor) return { message: upgradeMessage('brandColor', personal) }
  }
  const supabase = await createClient()
  const { data, error } = await supabase.from('businesses').update({ brand_color: color }).eq('id', businessId).select('id')
  if (error || !data?.length) return { message: 'We couldn’t save the color. Try again.' }
  revalidatePath('/', 'layout')
  return { ok: true, message: color ? 'Color saved.' : 'You’re using our color again.' }
}

export interface MeasuringState { ok?: boolean; message?: string; errors?: { ga?: string; pixel?: string } }

/** The host's own Google Analytics and Meta Pixel on their booking pages (D-164). Blank turns either off. */
export async function saveMeasuring(businessId: string, _state: MeasuringState, form: FormData): Promise<MeasuringState> {
  const { membership, business } = await requireWorkspace()
  if (business.id !== businessId) return { message: 'You switched accounts. Reopen these settings.' }
  if (!canManageTeam(membership.role)) return { message: 'Only the owner can change this.' }
  const typed = { ga: String(form.get('ga') ?? '').trim(), pixel: String(form.get('pixel') ?? '').trim() }
  const saved = { google_analytics_id: googleAnalyticsId(typed.ga), meta_pixel_id: metaPixelId(typed.pixel) }
  const errors = {
    ...(typed.ga && !saved.google_analytics_id && { ga: /^(UA|GTM|AW)-/i.test(typed.ga) ? 'That’s a different kind of ID. Use the measurement ID, which starts with G-' : 'Enter a measurement ID, like G-ABC123DEF4' }),
    ...(typed.pixel && !saved.meta_pixel_id && { pixel: 'Enter just the number, like 123456789012345' }),
  }
  if (Object.keys(errors).length) return { errors }
  if (typed.ga || typed.pixel) {
    const { limits, personal } = await workspacePlan(businessId)
    if (!limits.measuring) return { message: upgradeMessage('measuring', personal) }
  }
  const supabase = await createClient()
  const { data, error } = await supabase.from('businesses').update(saved).eq('id', businessId).select('id')
  if (error || !data?.length) return { message: 'We couldn’t save this. Try again.' }
  revalidatePath('/app/settings', 'layout')
  return { ok: true, message: typed.ga || typed.pixel ? 'Saved. New visits will show up in your account.' : 'Turned off.' }
}

/** Upload or remove the logo. Mirrors saveProfilePhoto: new file first, then the row, then the old file. */
export async function saveBusinessLogo(businessId: string, previousPath: string | null, _state: OpeningHoursState, form: FormData): Promise<OpeningHoursState> {
  const { membership, business } = await requireWorkspace()
  if (business.id !== businessId) return { message: 'You switched businesses. Reopen these settings.' }
  if (!canManageTeam(membership.role)) return { message: 'Only the owner can change the logo.' }
  const supabase = await createClient()
  const logos = supabase.storage.from(BUSINESS_LOGOS)
  const remove = form.get('intent') === 'remove'
  let path: string | null = null
  if (!remove) {
    const file = form.get('logo')
    if (!(file instanceof File) || !file.size || file.size > MAX_LOGO_BYTES) return { message: 'Choose an image up to 750 KB.' }
    const bytes = Buffer.from(await file.arrayBuffer())
    const type = profilePhotoType(bytes)
    if (!type) return { message: 'Choose a JPG, PNG, or WebP image.' }
    path = `${businessId}/${randomUUID()}.${type.extension}`
    const { error } = await logos.upload(path, bytes, { contentType: type.mime, cacheControl: '31536000' })
    if (error) return { message: 'We couldn’t upload the logo. Try again.' }
  }
  const update = supabase.from('businesses').update({ logo_path: path }).eq('id', businessId)
  const scoped = previousPath ? update.eq('logo_path', previousPath) : update.is('logo_path', null)
  const { data, error } = await scoped.select('id')
  if (error || !data?.length) {
    if (!error && path) await logos.remove([path])
    return { message: 'We couldn’t save the logo. Reload the page and try again.' }
  }
  if (previousPath) await logos.remove([previousPath])
  revalidatePath('/app', 'layout')
  revalidatePath('/b', 'layout')
  revalidatePath('/[business]', 'layout')
  return { ok: true, message: remove ? 'Logo removed.' : 'Logo saved.' }
}
