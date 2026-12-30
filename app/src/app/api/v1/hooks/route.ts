import { z } from 'zod'
import { answer, refuse, withKey } from '@/lib/api/respond'
import { upgradeMessage } from '@/lib/billing/plans'
import { workspacePlan } from '@/lib/billing/server'
import { readAddress } from '@/lib/webhooks/address'
import { addKeyWebhook } from '@/lib/webhooks/server'
import { EVENTS } from '@/lib/webhooks/words'

const Wanted = z.object({ url: z.string().max(2000), event: z.enum(EVENTS.map((e) => e.event) as [(typeof EVENTS)[number]['event']]) })

/** Someone turned a Zap on, so Zapier wants to hear about one kind of thing at this address (D-176). */
export const POST = (request: Request) => withKey(request, async ({ keyId, userId, business }) => {
  const wanted = Wanted.safeParse(await request.json().catch(() => null))
  if (!wanted.success) return refuse(400, `Send a JSON "url" and an "event": ${EVENTS.map((e) => e.event).join(', ')}.`)
  const { limits, personal } = await workspacePlan(business.id)
  if (!limits.webhooks) return refuse(403, upgradeMessage('zapier', personal))
  const address = readAddress(wanted.data.url)
  if ('problem' in address) return refuse(400, address.problem)
  const added = await addKeyWebhook({ keyId, userId, businessId: business.id }, address.url, wanted.data.event)
  return added === 'full' ? refuse(409, 'This account has as many Zaps listening as it can have. Turn off one you don’t use.') : answer({ id: added.id }, 201)
})
