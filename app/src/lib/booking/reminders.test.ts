import { describe, expect, it } from 'vitest'
import { guestReminder } from './emails'
import { DEFAULT_REMINDERS, REMINDER_TIMES, reminderLabel, remindersSchema, remindersToSave } from './reminders'

describe('reminders the host controls (D-104)', () => {
  it('names each choice', () => {
    expect(REMINDER_TIMES.map(reminderLabel)).toEqual(['30 minutes', '1 hour', '2 hours', '4 hours', '12 hours', '1 day', '2 days', '3 days', '1 week'])
  })

  it('takes up to three, and drops repeats', () => {
    expect(remindersSchema.safeParse([60, 1440, 2880]).success).toBe(true)
    expect(remindersSchema.safeParse([60, 120, 1440, 2880]).success).toBe(false)
    expect(remindersSchema.safeParse([5]).success).toBe(false)
    expect(remindersToSave([60, 2880, 60])).toEqual([2880, 60])
    expect(remindersToSave([])).toEqual([])
    // Nothing to save when it's what happens anyway.
    expect(remindersToSave(DEFAULT_REMINDERS)).toBeNull()
  })

  it('puts the host’s own words in the email, safely', () => {
    const d = { businessName: 'Tess Goal', title: 'Pottery', hostName: 'Tess Goal', guestName: 'Gus', start: new Date('2031-06-04T10:00:00Z'), end: new Date('2031-06-04T10:30:00Z'), timeZone: 'UTC', location: null }
    const m = guestReminder(d, 'Bring an apron.\n\nPark <behind> the studio.')
    expect(m.text).toContain('Bring an apron.\nPark <behind> the studio.')
    expect(m.html).toContain('>Bring an apron.</p>')
    expect(m.html).toContain('>Park &lt;behind&gt; the studio.</p>')
    expect(guestReminder(d).text).toBe(guestReminder(d, null).text)
  })
})
