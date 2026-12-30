import { modifyRouteRegex } from 'next/dist/lib/redirect-status'
import { getPathMatch } from 'next/dist/shared/lib/router/utils/path-match'
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { GET } from '../app/api/measure/route'
import nextConfig from '../../next.config'

/** The headers a page gets, matched the way Next.js does it. */
async function headersFor(path: string) {
  const rules = await nextConfig.headers!()
  const sent = rules.filter((r) => getPathMatch(r.source, { strict: true, removeUnnamedParams: true, regexModifier: (regex) => modifyRouteRegex(regex), sensitive: false })(path)).flatMap((r) => r.headers)
  expect(new Set(sent.map((h) => h.key)).size, `${path} gets a header twice`).toBe(sent.length)
  return Object.fromEntries(sent.map((h) => [h.key, h.value]))
}

describe('security headers', () => {
  it('keep every page out of other sites’ frames (D-084)', async () => {
    const pages = ['/', '/app', '/app/bookings/1', '/sign-in', '/m/token', '/c/token', '/s/token', '/p/token', '/o/token', '/o/paid/token', '/o/invoice/token', '/ada', '/ada/intro', '/b/ada/intro', '/ada/intro/booked/1', '/api/stripe/webhook', '/onboarding',
      '/embed', '/embed/', '/embed/ada', '/embed/ada/intro/booked', '/embed/ada/intro/x/y', '/embedded/ada/intro', '/app/embed/ada/intro', '/api/measure/x', '/api/measured', '/app/api/measure']
    for (const page of pages) {
      const h = await headersFor(page)
      expect(h['Content-Security-Policy'], page).toContain("frame-ancestors 'self'")
      expect(h['X-Frame-Options'], page).toBe('SAMEORIGIN')
      expect(h['Strict-Transport-Security'], page).toBeTruthy()
    }
  })
  it('let other sites show the pages made for them (D-096)', async () => {
    const h = await headersFor('/embed/ada/intro')
    expect(h['Content-Security-Policy']).toBe("base-uri 'self'; object-src 'none'")
    expect(h['X-Frame-Options']).toBeUndefined()
    expect(h['Referrer-Policy']).toBe('strict-origin-when-cross-origin')
  })
  it('seal the frame a host’s Google Analytics runs in, and let scripts from elsewhere run nowhere else (D-164)', async () => {
    const h = await headersFor('/api/measure')
    expect(h['Content-Security-Policy']).toBeUndefined()
    const answer = GET()
    const policy = answer.headers.get('content-security-policy')!
    expect(policy).toMatch(/(^|; )sandbox allow-scripts$/)
    expect(policy).toContain("default-src 'none'")
    expect(policy).not.toMatch(/unsafe|\*(?!\.(google-analytics|analytics\.google)\.com)|allow-same-origin/)
    // The browser only runs our part of it if this is right.
    const [, script] = /<script>([\s\S]*)<\/script>/.exec(await answer.text())!
    expect(policy).toContain(`'sha256-${createHash('sha256').update(script).digest('base64')}'`)
  })
})
