import { describe, expect, it } from 'vitest'
import { addsLengths, lengthOptions, lengthText, lengthsSchema, pageForLength, parseLengths, priceText } from './lengths'

const opt = (minutes: number, priceCents: number | null = null) => ({ minutes, priceCents })
const problem = (value: unknown) => lengthsSchema.safeParse(value).error?.issues[0]?.message

describe('several lengths (D-100)', () => {
  it('is one length until the host adds choices', () => {
    const page = { durationMinutes: 30, priceCents: 4500, lengths: [] as unknown }
    expect(lengthOptions(page)).toEqual([opt(30, 4500)])
    expect(lengthOptions({ ...page, lengths: [opt(60, 9000), opt(15, 2500)] })).toEqual([opt(15, 2500), opt(60, 9000)])
    expect(pageForLength(page, opt(60, 9000))).toMatchObject({ durationMinutes: 60, priceCents: 9000 })
  })

  it('refuses choices that make no sense, and ignores any that got in anyway', () => {
    expect(problem([opt(30)])).toContain('Add another length')
    expect(problem([opt(30), opt(30)])).toContain('the same')
    expect(problem([opt(30, 4500), opt(60)])).toContain('Give every length a price')
    expect(problem([opt(4), opt(30)])).toContain('at least 5')
    expect(problem([opt(30), opt(481)])).toContain('at most 480')
    expect(problem([opt(30, 10), opt(60, 9000)])).toContain('$0.50')
    expect(problem([15, 20, 25, 30, 35, 40, 45].map((m) => opt(m)))).toContain('at most 6')
    for (const bad of [null, 'x', [opt(30)], [{ minutes: '30' }]]) expect(parseLengths(bad)).toEqual([])
    expect(lengthOptions({ durationMinutes: 20, priceCents: null, lengths: 'x' })).toEqual([opt(20)])
  })

  it('knows when something new is offered', () => {
    const before = [opt(15, 2500), opt(30, 4500)]
    expect(addsLengths(before, [opt(30, 4500)])).toBe(false)
    expect(addsLengths(before, [opt(15, 2500), opt(30, 5000)])).toBe(true)
    expect(addsLengths(before, [...before, opt(60, 9000)])).toBe(true)
  })

  it('says them the way people do', () => {
    expect(lengthText([opt(30)])).toBe('30 minutes')
    expect(lengthText([opt(15), opt(30), opt(60)])).toBe('15, 30 or 60 minutes')
    expect(lengthText([opt(15), opt(30)], 'min')).toBe('15 or 30 min')
    expect(priceText([opt(15), opt(30)])).toBeNull()
    expect(priceText([opt(15, 2500), opt(30, 2500)])).toBe('$25')
    expect(priceText([opt(15, 2500), opt(30, 4550)])).toBe('$25–$45.50')
  })
})
