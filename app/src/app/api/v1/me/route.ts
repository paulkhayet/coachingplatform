import { answer, withKey } from '@/lib/api/respond'

/** Which account a key is for (D-176). Zapier asks this to check a key, and calls the connection by `account`. */
export const GET = (request: Request) => withKey(request, async ({ business }) => answer({ id: business.id, account: business.name, timezone: business.timezone }))
