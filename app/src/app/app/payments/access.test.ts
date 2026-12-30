import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const pages = readdirSync(import.meta.dirname, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('page.tsx') && f !== 'page.tsx')

describe('Payments pages', () => {
  it('finds them', () => expect(pages.length).toBeGreaterThan(8))
  // The layout's check isn't enough: Next still sends what the page inside it draws.
  it.each(pages)('%s checks for itself that this person runs payments', (page) => {
    expect(readFileSync(join(import.meta.dirname, page), 'utf8')).toMatch(/await (Promise\.all\(\[)?(requirePayments\(\)|myOffer\()/)
  })
})
