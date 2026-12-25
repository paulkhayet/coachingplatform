import 'server-only'
import { redirect } from 'next/navigation'
import { bookingPath } from './links'
import { movedLink } from './server'

type Query = Record<string, string | string[] | undefined>

/** The rest of an address, so whatever came with an old link reaches the new one. */
export function queryString(query: Query) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) for (const v of [value ?? []].flat()) params.append(key, v)
  const text = params.toString()
  return text ? `?${text}` : ''
}

/**
 * Sends someone who opened a link that has since been changed to where it is now (D-099); otherwise does
 * nothing. A temporary redirect, because browsers remember permanent ones and the owner may change it back.
 */
export async function forwardOldLink(business: string, page: string | undefined, query: Query = {}, address = bookingPath) {
  const now = await movedLink(business, page)
  if (now) redirect(`${address(now.business, now.page)}${queryString(query)}`)
}
