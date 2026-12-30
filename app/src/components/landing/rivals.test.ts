import { describe, expect, it } from 'vitest'
import { costsFor } from './rivals'

const totals = (people: number, years?: number) => Object.fromEntries(costsFor(people, years).map((c) => [c.name, c.total / 100]))

describe('what the home page says others cost (D-184)', () => {
  it('adds up, at the prices we read on their pages', () => {
    expect(totals(1)).toEqual({ 'schedulefa.st': 49, Calendly: 360, 'Cal.com': 432, SavvyCal: 600 })
    expect(totals(5)).toEqual({ 'schedulefa.st': 145, 'Cal.com': 2160, Calendly: 2880, SavvyCal: 3000 })
  })

  it('still has us costing the least, which the page says. If a price of ours goes up, its words may have to change', () => {
    for (const people of [1, 5]) expect(costsFor(people)[0].ours, `${people}`).toBe(true)
    // And from the first year, too.
    for (const people of [1, 5]) expect(costsFor(people, 1)[0].ours, `${people}, one year`).toBe(true)
  })
})
