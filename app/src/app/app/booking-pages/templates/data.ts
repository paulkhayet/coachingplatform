import 'server-only'
import type { TemplatePart } from '@/lib/booking/template-parts'
import { createClient } from '@/lib/supabase/server'

export interface TemplateRow {
  id: string
  title: string
  slug: string
  /** By their names in the code, as saveTemplate keeps them. */
  settings: Record<string, unknown>
  locked: TemplatePart[]
  everyone: boolean
  updated_at: string
  targets: { membership_id: string | null; group_id: string | null }[]
  copies: { id: string; slug: string; active: boolean; host_membership_id: string }[]
}

const COLUMNS = 'id, title, slug, settings, locked, everyone, updated_at, targets:event_type_template_targets(membership_id, group_id), copies:booking_pages(id, slug, active, host_membership_id)'

export async function templatesOf(businessId: string): Promise<TemplateRow[]> {
  const { data } = await (await createClient()).from('event_type_templates').select(COLUMNS).eq('business_id', businessId).order('title').returns<TemplateRow[]>()
  return data ?? []
}

export async function templateOf(businessId: string, id: string): Promise<TemplateRow | null> {
  const { data } = await (await createClient()).from('event_type_templates').select(COLUMNS).eq('business_id', businessId).eq('id', id).maybeSingle<TemplateRow>()
  return data
}

/** "Sales and Ana López", or everyone. */
export function whoFor(t: Pick<TemplateRow, 'everyone' | 'targets'>, groups: { id: string; name: string }[], people: { id: string; name: string }[]) {
  if (t.everyone) return 'Everyone'
  const names = [...groups.filter((g) => t.targets.some((x) => x.group_id === g.id)), ...people.filter((p) => t.targets.some((x) => x.membership_id === p.id))].map((x) => x.name)
  return names.length > 3 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more` : names.length ? new Intl.ListFormat('en-US').format(names) : 'Nobody yet'
}
