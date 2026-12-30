import { describe, expect, it } from 'vitest'
import { inTheme } from '@/lib/email/layout'
import { guestReminder } from './emails'
import { formatCents } from './policy'
import { MAX_REMINDER_NOTE } from './reminders'
import { SAMPLE_GUEST, sampleReminder, sampleSchema, sampleStart, type ReminderSample, type SenderLook } from './reminder-sample'

const look: SenderLook = { businessName: 'Tess Goal', logoUrl: 'https://example.com/logo.png', photoUrl: null, color: '#aa3355', hideBranding: true, timeZone: 'America/Los_Angeles' }
const sample: ReminderSample = { title: 'Pottery', hosts: 'Tess Goal', minutes: 45, severalLengths: false, locationType: 'in_person', locationDetail: '1 Kiln Street', makesLink: true, group: false, needsApproval: false, price: '', note: '', cancelPolicy: '' }
// A Thursday evening in Los Angeles, already Friday in UTC.
const now = new Date('2027-01-08T02:00:00Z')
const make = (change: Partial<ReminderSample> = {}, test = false) => sampleReminder(look, { ...sample, ...change }, { now, manageUrl: 'https://example.com/m', test })

describe('the reminder preview and test (D-141)', () => {
  it('is the email guests really get', () => {
    const start = sampleStart(now, look.timeZone)
    const real = guestReminder({ ...look, title: 'Pottery', hostName: 'Tess Goal', guestName: SAMPLE_GUEST, start, end: new Date(start.getTime() + 45 * 60_000), location: '1 Kiln Street', manageUrl: 'https://example.com/m' }, 'Bring an apron.')
    expect(make({ note: 'Bring an apron.' })).toEqual(real)
    expect(real.html).toContain('https://example.com/logo.png')
    expect(real.html).not.toContain('Sent by schedulefa.st')
  })

  it('is at 10 AM where the business is, never on a weekend', () => {
    expect(sampleStart(now, 'America/Los_Angeles').toISOString()).toBe('2027-01-08T18:00:00.000Z')
    // A day later that's a Saturday, so it's Monday.
    expect(sampleStart(new Date('2027-01-09T02:00:00Z'), 'America/Los_Angeles').toISOString()).toBe('2027-01-11T18:00:00.000Z')
    expect(sampleStart(new Date('2027-01-08T02:00:00Z'), 'Asia/Tokyo').toISOString()).toBe('2027-01-11T01:00:00.000Z')
  })

  it('puts the host’s words in, safely', () => {
    const { html, text } = make({ note: 'Park <behind> the studio.\n\n<img src=x onerror=alert(1)>' })
    expect(html).toContain('>Park &lt;behind&gt; the studio.</p>')
    expect(html).not.toContain('<img src=x')
    expect(text).toContain('Park <behind> the studio.')
  })

  it('shows a link of its own only when there would be one', () => {
    expect(make({ locationType: 'google_meet' }).text).toContain('Where: https://meet.google.com/')
    expect(make({ locationType: 'zoom' }).text).toContain('Where: https://zoom.us/j/')
    expect(make({ locationType: 'zoom', makesLink: false }).text).toContain('Where: Tess Goal will send you the meeting link.')
    // What was typed for somewhere else isn't used.
    expect(make({ locationType: 'zoom' }).text).not.toContain('Kiln')
    expect(make({ locationType: 'phone', locationDetail: 'I’ll call you' }).text).toContain('Where: I’ll call you')
    expect(make({ locationType: 'phone', locationDetail: '' }).text).not.toContain('Where:')
    expect(make({ locationType: 'video_link', locationDetail: '' }).text).toContain('Where: Tess Goal will email you the meeting link before you meet.')
  })

  it('follows the length, the price and who can change it', () => {
    expect(make().text).not.toContain('Length:')
    expect(make({ severalLengths: true }).text).toContain('Length: 45 minutes')
    expect(make().text).not.toContain('Payment:')
    for (const [typed, cents] of [['45', 4500], ['$45.50', 4550], ['1,200', 120_000]] as const) expect(make({ price: typed }).text).toContain(`Payment: ${formatCents(cents)} paid`)
    expect(make({ price: 'abc' }).text).not.toContain('Payment:')
    expect(make().text).toContain('Reschedule or cancel: ')
    expect(make({ group: true }).text).toContain('Cancel your place: ')
    expect(make({ needsApproval: true }).text).toContain('Cancel this booking: ')
  })

  it('says it’s a test only when it’s sent as one', () => {
    const [preview, test] = [make(), make({}, true)]
    expect(preview.text).not.toContain('test')
    expect(test.subject).toBe(`Test: ${preview.subject}`)
    expect(test.text).toBe(`${preview.text} This is a test you sent yourself, so its links don’t lead to a real booking.`)
  })

  it('can be drawn in the app’s own theme, whatever the computer’s is', () => {
    const { html } = make()
    const asks = html.split('prefers-color-scheme').length - 1
    expect(asks).toBeGreaterThan(0)
    for (const [theme, answer] of [['light', '(max-width:0)'], ['dark', '(min-width:0)']] as const) {
      const shown = inTheme(html, theme)
      expect(shown).not.toContain('prefers-color-scheme')
      expect(shown.split(answer).length - 1).toBe(asks)
    }
  })

  it('takes nothing longer than the form does', () => {
    expect(sampleSchema.safeParse(sample).success).toBe(true)
    expect(sampleSchema.safeParse({ ...sample, note: 'x'.repeat(MAX_REMINDER_NOTE + 1) }).success).toBe(false)
    expect(sampleSchema.safeParse({ ...sample, title: 'x'.repeat(81) }).success).toBe(false)
    expect(sampleSchema.safeParse({ ...sample, locationType: 'moon' }).success).toBe(false)
  })
})
