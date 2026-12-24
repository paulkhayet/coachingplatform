import { describe, expect, it } from 'vitest'
import { RESERVED_SLUGS, bookingPath, embedCode, isReservedSlug } from './links'
import { readdirSync } from 'node:fs'
import path from 'node:path'

describe('booking links (D-077)', () => {
  it('are short, and keep /b/ for an older slug the site needs', () => {
    expect(bookingPath('paul')).toBe('/paul')
    expect(bookingPath('paul', '30min')).toBe('/paul/30min')
    expect(bookingPath('pricing', 'intro')).toBe('/b/pricing/intro')
  })
  it('never hide a page of the site: every top-level route is reserved or too short to be a slug', () => {
    const root = path.resolve(import.meta.dirname, '../../app')
    const routes = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory())
      .flatMap((d) => (d.name.startsWith('(') ? routes(path.join(dir, d.name)) : d.name.startsWith('[') ? [] : [d.name]))
    const taken = [...routes(root), ...readdirSync(path.resolve(root, '../../public')).filter((f) => !f.includes('.'))]
    expect(taken.length).toBeGreaterThan(10)
    for (const name of taken) expect(name.length < 3 || isReservedSlug(name), name).toBe(true)
  })
  it('lists each reserved word once, as a possible slug', () => {
    expect(new Set(RESERVED_SLUGS).size).toBe(RESERVED_SLUGS.length)
    for (const slug of RESERVED_SLUGS) expect(slug, slug).toMatch(/^[a-z0-9](?:[a-z0-9-]{1,48}[a-z0-9])$/)
  })
  it('makes a snippet for other websites that a title can’t break out of (D-096)', () => {
    expect(embedCode('https://x.test', 'ada', 'intro', 'Intro call')).toBe('<iframe src="https://x.test/embed/ada/intro" title="Intro call" loading="lazy" style="width:100%;height:700px;border:0"></iframe>')
    expect(embedCode('https://x.test', 'ada', 'intro', '"><script>alert(1)</script> & co')).toContain('title="&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt; &amp; co"')
  })
})
