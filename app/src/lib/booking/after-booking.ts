import { z } from 'zod'

// Where guests go once they've booked (D-162): our own confirmation, which can have the host's links, or the host's page.

export interface AfterLink { label: string; url: string }

export const MAX_AFTER_LINKS = 3
export const MAX_LINK_LABEL = 60
const MAX_URL = 500

/**
 * The full address of a page on the web, or null. "example.com/thanks" works too, as that's how people write them.
 * Only https, which also keeps out addresses that would run code, and none with a password in them.
 */
export function webAddress(typed: string): string | null {
  const text = typed.trim()
  if (!text || /\s/.test(text)) return null
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) && !/^[^/]+\.[a-z]+:\d/i.test(text) ? text : `https://${text}`)
    return url.protocol === 'https:' && !url.username && !url.password && /^[^.].*\.[a-z][a-z0-9-]+$/i.test(url.hostname) ? url.href : null
  } catch {
    return null
  }
}

/** "example.com", for saying where a link goes. */
export const siteOf = (url: string) => new URL(url).hostname.replace(/^www\./, '')

const address = z.string().max(MAX_URL, `Use at most ${MAX_URL} characters`).transform((text, ctx) => {
  const url = webAddress(text)
  if (url) return url
  ctx.addIssue({ code: 'custom', message: /^http:/i.test(text.trim()) ? 'It has to be a secure page, starting with https://' : 'Enter a web address, like example.com/thanks' })
  return z.NEVER
})

/** Blank is our own confirmation. */
export const afterUrlSchema = z.union([z.string().trim().length(0).transform(() => null), address])
export const afterLinksSchema = z.array(z.object({ label: z.string().trim().min(1, 'Give each link a name').max(MAX_LINK_LABEL, `Use at most ${MAX_LINK_LABEL} characters for a name`), url: address })).max(MAX_AFTER_LINKS, `Add up to ${MAX_AFTER_LINKS} links`)

/** The links as saved. Anything that isn't one is left out. */
export function parseAfterLinks(saved: unknown): AfterLink[] {
  return Array.isArray(saved) ? saved.filter((l): l is AfterLink => typeof l?.label === 'string' && typeof l?.url === 'string' && webAddress(l.url) !== null).slice(0, MAX_AFTER_LINKS) : []
}
