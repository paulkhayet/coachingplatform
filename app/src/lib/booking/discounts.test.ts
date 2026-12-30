import { describe, expect, it } from 'vitest'
import { afterDiscount, cleanCode, offText } from './discounts'

describe('discounts (D-171)', () => {
  const percent = (percentOff: number) => ({ percentOff, amountOffCents: null })
  const amount = (amountOffCents: number) => ({ percentOff: null, amountOffCents })

  it('takes off a share, to the nearest cent, or an amount', () => {
    expect(afterDiscount(4500, percent(20))).toEqual({ price: 3600, off: 900 })
    expect(afterDiscount(3333, percent(15))).toEqual({ price: 2833, off: 500 })
    expect(afterDiscount(4500, amount(1000))).toEqual({ price: 3500, off: 1000 })
  })

  it('makes it free when there’s nothing left, or too little for a card', () => {
    expect(afterDiscount(4500, percent(100))).toEqual({ price: 0, off: 4500 })
    expect(afterDiscount(4500, amount(9000))).toEqual({ price: 0, off: 4500 })
    expect(afterDiscount(4500, amount(4451))).toEqual({ price: 0, off: 4500 })
    expect(afterDiscount(4500, amount(4450))).toEqual({ price: 50, off: 4450 })
  })

  it('reads a code however it’s typed, and says what it takes off', () => {
    expect(cleanCode(' spring 20 ')).toBe('SPRING20')
    expect([offText(percent(20)), offText(amount(1000)), offText(amount(1050))]).toEqual(['20% off', '$10 off', '$10.50 off'])
  })
})
