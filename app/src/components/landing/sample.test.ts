import { describe, expect, it } from 'vitest'
import { localDay, zonedParts } from '@/lib/zoned-time'
import { sampleMonth, sampleStarts } from './sample'

describe('the home page’s sample calendar', () => {
  it('starts with next month, over the end of a year too', () => {
    const [first, second] = [0, 1].map((later) => sampleMonth(new Date('2026-12-25T12:00:00Z'), later))
    expect([first.year, first.month, first.length, first.tuesday]).toEqual([2027, 0, 31, 12])
    expect([second.year, second.month, second.length, second.tuesday]).toEqual([2027, 1, 28, 9])
  })

  it.each(['America/Los_Angeles', 'Europe/London', 'Asia/Kolkata', 'Pacific/Auckland'])('keeps office hours on weekdays in %s, and is always ahead', (zone) => {
    // Every month of a year, so the clocks change in some of them.
    for (let m = 0; m < 12; m++) {
      const now = new Date(Date.UTC(2027, m, 28))
      const month = sampleMonth(now)
      const starts = sampleStarts(month, zone)
      for (const s of starts) {
        expect(zonedParts(s, zone).hour).toBeGreaterThanOrEqual(9)
        expect(zonedParts(s, zone).hour).toBeLessThan(17)
        expect([0, 6]).not.toContain(new Date(localDay(s, zone)).getUTCDay())
        expect(s.getTime()).toBeGreaterThan(now.getTime())
      }
      // The day that's open when the page loads has its six times.
      expect(starts.filter((s) => zonedParts(s, zone).day === month.tuesday)).toHaveLength(6)
    }
  })
})
