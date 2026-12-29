import { createClient } from '@supabase/supabase-js'
import { and, eq } from 'drizzle-orm'
import { adminDb } from '@/db/server'
import { businesses, profiles } from '@/db/schema'
import { supabaseKey, supabaseUrl } from '@/lib/env'
import { PROFILE_PHOTOS, profilePhotoType } from '@/lib/profile-photo'

// The photo on a personal account, for emails (D-142). Links straight to the file run out after ten minutes. It's the
// one anyone can see on their booking page, and storage has the last word: we ask as a visitor who isn't signed in,
// and only a personal account's current photo is open to them (0033_personal_accounts).

const missing = () => new Response('Not found', { status: 404, headers: { 'cache-control': 'public, max-age=60' } })

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) return missing()
  const [owner] = await adminDb().select({ photo: profiles.avatarPath }).from(businesses)
    .innerJoin(profiles, eq(profiles.id, businesses.createdBy))
    .where(and(eq(businesses.id, id), eq(businesses.kind, 'personal')))
  if (!owner?.photo) return missing()
  const visitor = createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data } = await visitor.storage.from(PROFILE_PHOTOS).download(owner.photo)
  const photo = data && Buffer.from(await data.arrayBuffer())
  // Says what it is from the picture itself, never from what it was called.
  const type = photo && profilePhotoType(photo)
  if (!type) return missing()
  // Kept for five minutes, so one that's removed is soon gone everywhere.
  return new Response(new Uint8Array(photo), { headers: { 'content-type': type.mime, 'cache-control': 'public, max-age=300, s-maxage=300', 'x-content-type-options': 'nosniff' } })
}
