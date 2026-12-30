import { existsSync, readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import { planLimits } from '@/lib/billing/plans'
import { GUIDES, HELP_PATH, SECTIONS, findGuide, plansFor } from './guides'
import pictures from './pictures.json'
import { blocks, inline, type Block } from './text'

// Guides go out of date without anyone touching them: a button gets a new name, a page moves, a plan changes. These say so.

const SRC = path.resolve(import.meta.dirname, '..')
const app = path.join(SRC, 'app')
/** The site, without the guides themselves. */
const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
  .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && !/^(help|components\/help|app\/help)\//.test(f))
  .map((f) => ({ name: f, code: readFileSync(path.join(SRC, f), 'utf8') }))
/** Not the home page and legal pages, which only talk about the app, or the forms' error messages, which repeat names the forms may have dropped. */
const inTheApp = files.filter((f) => !/^(components\/landing|app\/\(legal\))\/|schemas\.ts$/.test(f.name))

const tidy = (text: string) => text.replaceAll('&amp;', '&').replaceAll(/&(apos|rsquo);/g, '’').replaceAll(/\s+/g, ' ').trim()

/** Everything the app could show: each piece of text on a page, and each piece of text in the code. */
function wordsInTheApp() {
  const words = new Set<string>()
  const see = (node: ts.Node) => {
    if (ts.isJsxText(node) || ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
      const text = tidy(node.text)
      words.add(text)
      // A question or a sentence can be named without its last mark.
      words.add(text.replace(/[?.:…]$/, ''))
    }
    ts.forEachChild(node, see)
  }
  for (const f of inTheApp) see(ts.createSourceFile(f.name, f.code, ts.ScriptTarget.Latest, false, f.name.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS))
  return words
}

const linesOf = (b: Block): string[] => (b.type === 'steps' || b.type === 'points' ? b.items : b.type === 'table' ? b.rows.flat() : b.type === 'picture' ? [] : [b.text])
const written = GUIDES.filter((g) => !g.own).map((g) => ({ guide: g, blocks: blocks(g.body) }))
const parts = written.flatMap(({ guide, blocks }) => blocks.flatMap(linesOf).flatMap((line) => inline(line).map((part) => ({ guide: guide.name, ...part }))))

const FORM = 'app/app/booking-pages/form.tsx'
/** Labels the check above can't see whole, mostly because the app puts them together: which file has them, and what to look for there. */
const PUT_TOGETHER: Record<string, [file: string, ...pieces: string[]]> = {
  'Create event type': ['app/app/booking-pages/new/page.tsx', 'Create<span className="max-sm:sr-only"> event type</span>'],
  'Let guests choose from several': [FORM, "'guests'", 'Let {them} choose from several'],
  'Let guests add a note': [FORM, 'Let {them} add a note'],
  'Let guests bring others': [FORM, 'Let {them} bring others'],
  'Accept each booking yourself': [FORM, "Accept each booking {", "'yourself'}</Choice>"],
  'Accept each booking first': [FORM, "Accept each booking {", "'first' : "],
  'Set hours just for this event type': [FORM, "Set hours just for this {", "'event type'}</Choice>"],
  'Next 7 days': ['app/app/availability/page.tsx', 'PREVIEW_DAYS = 7', 'Next {PREVIEW_DAYS} days'],
  'Video call link': ['lib/booking/schemas.ts', "label: 'Video call link'"],
  'Off, so guests can’t book it': ['app/app/booking-pages/(tabs)/(types)/page.tsx', "'Off'}, so guests can’t book it"],
}

describe('the documentation (D-186)', () => {
  it('only names buttons, pages and settings the app has', () => {
    const words = wordsInTheApp()
    const missing = parts.filter((p) => p.type === 'screen')
      // "Settings → Plan" is two names.
      .flatMap((p) => p.text.split(' → ').map((name) => ({ guide: p.guide, name })))
      .filter(({ name }) => !words.has(name) && !words.has(name.replace(/[?.:…]$/, '')) && !Object.hasOwn(PUT_TOGETHER, name))
    expect(missing.map((m) => `${m.guide}: ${m.name}`)).toEqual([])
  })

  it('finds the names it can’t see whole', () => {
    for (const [name, [file, ...pieces]] of Object.entries(PUT_TOGETHER)) {
      expect(parts.some((p) => p.type === 'screen' && p.text.split(' → ').includes(name)), `${name} isn’t in any guide now`).toBe(true)
      for (const piece of pieces) expect(files.find((f) => f.name === file)?.code.includes(piece), `${name}: ${piece} in ${file}`).toBe(true)
    }
  })

  it('only links to pages that are there', () => {
    const page = (p: string) => ['', '(legal)', '(auth)'].some((group) => existsSync(path.join(app, group, p, 'page.tsx')))
    for (const p of parts) {
      if (p.type !== 'link' || p.href.startsWith('https://')) continue
      const [to, heading] = p.href.split('#')
      const guide = to.startsWith(`${HELP_PATH}/`) ? findGuide(to.slice(HELP_PATH.length + 1)) : undefined
      expect(Boolean(guide) || page(to), `${p.guide} links to ${p.href}`).toBe(true)
      if (guide && heading) expect(blocks(guide.body).some((b) => b.type === 'heading' && b.id === heading), `${p.guide} links to ${p.href}`).toBe(true)
    }
    // "Read [its title]" has to be the title, or the page that opens looks like the wrong one.
    for (const g of GUIDES) for (const [, words, name] of g.body.matchAll(/\b(?:[Rr]ead|[Ss]ee) \[([^\]]+)\]\(\/help\/([a-z0-9-]+)\)/g)) expect(words, `${g.name} links to ${name}`).toBe(findGuide(name)?.title)
    for (const g of GUIDES) for (const name of g.related ?? []) expect(findGuide(name), `${g.name} suggests ${name}`).toBeTruthy()
  })

  it('has every guide the rest of the site links to', () => {
    const named = files.flatMap((f) => [
      ...f.code.matchAll(/\b(?:help|guide)=\\?"([a-z0-9-]+)"/g),
      ...f.code.matchAll(/\b(?:help|guide): '([a-z0-9-]+)'/g),
      ...f.code.matchAll(/HELP_PATH\}\/([a-z0-9-]+)/g),
      ...(f.name === 'app/app/settings/help.tsx' ? f.code.matchAll(/'([a-z]+-[a-z-]+)'/g) : []),
    ].map((m) => ({ file: f.name, name: m[1] })))
    expect(named.length).toBeGreaterThan(25)
    for (const { file, name } of named) expect(findGuide(name), `${file} links to ${name}`).toBeTruthy()
  })

  it('describes every guide, once', () => {
    for (const key of ['name', 'title', 'description'] as const) expect(new Set(GUIDES.map((g) => g[key])).size, key).toBe(GUIDES.length)
    for (const g of GUIDES) {
      expect(g.name, g.name).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
      expect(g.description.length, g.name).toBeGreaterThan(20)
      // Longer than this, search engines cut it off.
      expect(g.description.length, g.name).toBeLessThan(160)
      expect(g.body.trim(), g.name).not.toBe('')
    }
    for (const s of SECTIONS) {
      expect(s.guides.length, s.title).toBeGreaterThan(0)
      expect(s.about, s.title).toBeTruthy()
    }
  })

  it('has headings in order', () => {
    for (const { guide, blocks } of written) {
      const levels = blocks.filter((b) => b.type === 'heading').map((b) => b.level)
      if (levels.length) expect(levels[0], guide.name).toBe(2)
      const ids = blocks.filter((b) => b.type === 'heading').map((b) => b.id)
      expect(new Set(ids).size, `${guide.name} has two headings with the same address`).toBe(ids.length)
    }
  })

  it('says which plans have something the way the plans do', () => {
    const [free, pro] = [planLimits('free'), planLimits('pro')]
    for (const g of GUIDES) {
      if (!g.needs) continue
      if (g.needs === 'team') { expect(plansFor(g), g.name).toBe('Team'); continue }
      // If Free gets it one day, its guide shouldn't say it needs a plan.
      expect(free[g.needs], `${g.name} is on Free`).toBe(false)
      expect(pro[g.needs], `${g.name} is on Pro`).toBe(true)
      expect(plansFor(g), g.name).toBe('Pro and Team')
    }
  })

  it('has every picture it shows, light and dark, and shows every one it has', () => {
    const shown = written.flatMap(({ guide, blocks }) => blocks.filter((b) => b.type === 'picture').map((b) => ({ guide: guide.name, ...b })))
    // The script that takes them, read as text because it isn't TypeScript.
    const taken = readFileSync(path.join(SRC, '../scripts/help-pictures-list.mjs'), 'utf8')
    for (const p of shown) {
      expect(Object.hasOwn(pictures, p.name), `${p.guide}: ${p.name}`).toBe(true)
      for (const file of [p.name, `${p.name}-dark`]) expect(existsSync(path.join(SRC, `../public/help/${file}.webp`)), `${p.guide}: ${file}.webp`).toBe(true)
      expect(p.alt.length, `${p.guide}: ${p.name}`).toBeGreaterThan(20)
      expect(taken.includes(`name: '${p.name}'`), `${p.name} can be taken again`).toBe(true)
    }
    const used = new Set(shown.map((p) => p.name))
    expect(Object.keys(pictures).filter((name) => !used.has(name))).toEqual([])
    expect(readdirSync(path.join(SRC, '../public/help')).filter((f) => !used.has(f.replace(/(-dark)?\.webp$/, '')))).toEqual([])
  })
})
