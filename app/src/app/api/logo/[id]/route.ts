import { and, eq } from 'drizzle-orm'
import { adminDb } from '@/db/server'
import { businesses } from '@/db/schema'
import { businessLogoUrl } from '@/lib/business-logo'
import { profilePhotoType } from '@/lib/profile-photo'

// A business's logo, for emails (D-148). Emails only show pictures from our own address, because spam filters trust
// a message less when its parts come from somewhere else. Logos are public, so there's nothing to check but whose it is.

const missing = () => new Response('Not found', { status: 404, headers: { 'cache-control': 'public, max-age=60' } })

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) return missing()
  // A personal account may still have one from when it was a business, but never shows it (D-142).
  const [business] = await adminDb().select({ logo: businesses.logoPath }).from(businesses).where(and(eq(businesses.id, id), eq(businesses.kind, 'business')))
  const url = businessLogoUrl(business?.logo)
  if (!url) return missing()
  const file = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(10_000) }).catch(() => null)
  if (!file?.ok) return missing()
  const logo = Buffer.from(await file.arrayBuffer())
  // Says what it is from the picture itself, never from what it was called.
  const type = profilePhotoType(logo)
  if (!type) return missing()
  // Kept for five minutes, so one that's removed is soon gone everywhere.
  return new Response(new Uint8Array(logo), { headers: { 'content-type': type.mime, 'cache-control': 'public, max-age=300, s-maxage=300', 'x-content-type-options': 'nosniff' } })
}
