import { existsSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { GUIDES, findGuide } from '@/help/guides'
import robots from './robots'
import sitemap from './sitemap'

vi.mock('@/lib/booking/server', () => ({ businessIdForSlug: vi.fn() }))
vi.mock('@/components/booking/public-shell', () => ({ PublicShell: () => null }))

describe('search engines (D-097)', () => {
  const { rules, sitemap: map } = robots()
  const blocked = (url: string) => [(rules as { disallow: string[] }).disallow].flat().some((rule) => (rule.endsWith('$') ? url === rule.slice(0, -1) : url.startsWith(rule)))

  it('stay out of the app, and nothing else', () => {
    for (const url of ['/app', '/app/bookings', '/onboarding', '/onboarding/ready', '/checkout', '/checkout?plan=pro', '/api/cron/reminders', '/auth/confirm']) expect(blocked(url), url).toBe(true)
    for (const url of ['/', '/privacy', '/sign-up', '/appleseed', '/appleseed/intro', '/onboarding-with-ada', '/checkout-ada', '/apiary', '/brand/share.png', '/apple-touch-icon.png']) expect(blocked(url), url).toBe(false)
  })

  it('are told about our own pages, which all exist', () => {
    expect(map).toBe('https://www.schedulefa.st/sitemap.xml')
    const paths = sitemap().map((p) => new URL(p.url).pathname)
    expect(paths).toContain('/')
    for (const g of GUIDES) expect(paths, g.name).toContain(`/help/${g.name}`)
    for (const p of paths) {
      expect(blocked(p), p).toBe(false)
      // Guides share one page (D-186).
      const guide = p.startsWith('/help/') && Boolean(findGuide(p.slice('/help/'.length)))
      expect(guide || ['', '(legal)'].some((group) => existsSync(path.join(import.meta.dirname, group, p, 'page.tsx'))), p).toBe(true)
    }
  })

  it('don’t list booking pages, at either address', async () => {
    // Pages inside these layouts get the same mark unless they set their own.
    expect((await import('./[business]/layout')).metadata.robots).toEqual({ index: false })
    expect((await import('./b/[business]/layout')).metadata.robots).toEqual({ index: false })
  })
})
