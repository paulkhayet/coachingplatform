import { describe, expect, it } from 'vitest'
import { lineText, readLines, totalOf, typedCents } from './invoice-lines'

const line = (what: string, price: string, quantity = '1') => ({ what, price, quantity })

describe('invoice lines (D-174)', () => {
  it('reads what was typed, leaving out blank lines', () => {
    const read = readLines([line('Design work', '80', '1.5'), line(' ', ''), line('Print', '$1,200.50')])
    expect(read).toEqual({ lines: [{ what: 'Design work', quantity: 1.5, cents: 8000 }, { what: 'Print', quantity: 1, cents: 120_050 }] })
    if (!('lines' in read)) return
    expect(totalOf(read.lines)).toBe(132_050)
    expect(read.lines.map(lineText)).toEqual(['Design work (1.5 × $80)', 'Print'])
  })

  it('says what’s wrong', () => {
    for (const [sent, problem] of [
      [[], 'at least one'], [[line('', '5')], 'what each amount is for'], [[line('A', '')], 'price for “A”'], [[line('A', 'lots')], 'price for “A”'], [[line('A', '5', '0')], 'how many'], [[line('A', '5', '1.234')], 'how many'],
      [[line('A', '0.10')], 'from $0.50'], [[line('A', '50001')], '$50,000'], ['nonsense', 'up to 20'], [[line('A', '-5')], 'price for “A”'],
    ] as const) expect(readLines(sent)).toEqual({ problem: expect.stringContaining(problem) })
    // Free things can be listed beside others.
    expect(readLines([line('Work', '50'), line('Travel', '0')])).toMatchObject({ lines: [{ cents: 5000 }, { cents: 0 }] })
  })

  it('adds up as it’s typed', () => {
    expect(typedCents(line('A', '45.5', '2'))).toBe(9100)
    for (const l of [line('A', ''), line('A', 'x'), line('A', '5', ''), line('A', '5', '-1')]) expect(typedCents(l)).toBeNull()
  })
})
