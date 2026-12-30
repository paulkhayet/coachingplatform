'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { eq } from 'drizzle-orm'
import { adminDb } from '@/db/server'
import { webhooks } from '@/db/schema'
import { upgradeMessage } from '@/lib/billing/plans'
import { workspacePlan } from '@/lib/billing/server'
import { allow } from '@/lib/rate-limit'
import { INTEGRATIONS_PATH, WEBHOOKS_PATH } from '@/lib/settings-paths'
import type { FieldErrors } from '@/lib/validation'
import { readAddress } from '@/lib/webhooks/address'
import { addWebhook, secretOf, setWebhookOn, testWebhook } from '@/lib/webhooks/server'
import { EVENTS } from '@/lib/webhooks/words'
import { connector, myWebhook } from './access'

// Webhooks (D-175). Only the server can read or write them, so each of these checks who's asking first.

export interface WebhookState { errors?: FieldErrors; message?: string; ok?: number }

const GONE = 'This webhook isn’t here any more. Refresh the page.'
const BUSY = 'That’s a lot in a short time. Please try again in an hour.'

function readForm(formData: FormData) {
  const address = readAddress(String(formData.get('url') ?? ''))
  const events = EVENTS.map((e) => e.event).filter((e) => formData.getAll('events').includes(e))
  const errors: FieldErrors = { ...('problem' in address ? { url: address.problem } : {}), ...(events.length ? {} : { events: 'Choose at least one' }) }
  return 'problem' in address || !events.length ? { errors } : { url: address.url, events }
}

export async function createWebhook(_prev: WebhookState, formData: FormData): Promise<WebhookState> {
  const workspace = await connector()
  if (!workspace) return { message: 'Only an owner or administrator can add webhooks.' }
  const { user, business } = workspace
  const { limits, personal } = await workspacePlan(business.id)
  if (!limits.webhooks) return { message: upgradeMessage('webhooks', personal) }
  const read = readForm(formData)
  if ('errors' in read) return { errors: read.errors }
  if (!(await allow('webhooksPerPerson', user.id))) return { message: BUSY }
  const added = await addWebhook(business.id, user.id, read.url, read.events)
  if (added === 'full') return { message: 'You have as many webhooks as an account can have. Delete one you don’t use.' }
  revalidatePath(INTEGRATIONS_PATH, 'layout')
  redirect(`${WEBHOOKS_PATH}/${added.id}?made=1`)
}

export async function changeWebhook(id: string, _prev: WebhookState, formData: FormData): Promise<WebhookState> {
  const found = await myWebhook(id)
  if (!found) return { message: GONE }
  const read = readForm(formData)
  if ('errors' in read) return { errors: read.errors }
  await adminDb().update(webhooks).set({ url: read.url, events: read.events, ...(read.url !== found.hook.url ? { failingSince: null } : {}) }).where(eq(webhooks.id, found.hook.id))
  revalidatePath(INTEGRATIONS_PATH, 'layout')
  return { ok: Date.now() }
}

export async function turnWebhook(id: string, on: boolean): Promise<WebhookState> {
  const found = await myWebhook(id)
  if (!found) return { message: GONE }
  if (on) {
    const { limits, personal } = await workspacePlan(found.business.id)
    if (!limits.webhooks) return { message: upgradeMessage('webhooks', personal) }
    if (!(await allow('webhooksPerPerson', found.user.id))) return { message: BUSY }
  }
  await setWebhookOn(found.hook.id, on)
  revalidatePath(INTEGRATIONS_PATH, 'layout')
  return { ok: Date.now() }
}

export async function deleteWebhook(id: string): Promise<WebhookState> {
  const found = await myWebhook(id)
  if (found) await adminDb().delete(webhooks).where(eq(webhooks.id, found.hook.id))
  revalidatePath(INTEGRATIONS_PATH, 'layout')
  return { ok: Date.now() }
}

/** Sends an example booking and says how it went, in our own words. */
export async function tryWebhook(id: string): Promise<{ ok: boolean; text: string }> {
  const found = await myWebhook(id)
  if (!found) return { ok: false, text: GONE }
  if (!(await allow('webhooksPerPerson', found.user.id))) return { ok: false, text: BUSY }
  const answer = await testWebhook(found.hook)
  return answer.ok ? { ok: true, text: `It arrived. Your software answered ${answer.code}.` } : { ok: false, text: `${answer.error}.` }
}

/** What we sign with, only when it's asked for. */
export async function showSecret(id: string): Promise<string | null> {
  const found = await myWebhook(id)
  return found ? secretOf(found.hook) : null
}
