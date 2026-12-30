import { z } from 'zod'
import { withKey } from '@/lib/api/respond'
import { removeKeyWebhook } from '@/lib/webhooks/server'

/** Someone turned a Zap off (D-176). Fine to ask twice: it's gone either way. */
export const DELETE = (request: Request, { params }: { params: Promise<{ id: string }> }) => withKey(request, async ({ keyId }) => {
  const { id } = await params
  if (z.uuid().safeParse(id).success) await removeKeyWebhook(keyId, id)
  return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } })
})
