import { describe, expect, it } from 'vitest'
import { bookingRows, type ExportRow } from './export'

const booking = (over: Partial<ExportRow> = {}): ExportRow => ({
  title: 'Intro', starts_at: '2026-12-25T03:30:00Z', ends_at: '2026-12-25T04:00:00Z', created_at: '2026-12-20T12:00:00Z', status: 'confirmed', cancelled_by: null, cancellation_note: null,
  guest_name: 'Jo', guest_email: 'jo@example.com', guest_phone: '+1 555 010 0199', other_guests: [], guest_notes: null, guest_timezone: 'Europe/Paris', answers: [], location_detail: null, price_cents: null, payment_status: 'not_required', ...over,
})

describe('bookingRows', () => {
  it('uses the account’s own days and 24-hour times', () => {
    const [headings, row] = bookingRows([booking()], 'America/Los_Angeles')
    expect(row).toHaveLength(headings.length)
    expect(row.slice(0, 9)).toEqual(['2026-12-24', '19:30', '20:00', '30', 'America/Los_Angeles', 'Intro', 'Jo', 'jo@example.com', '+1 555 010 0199'])
    expect(row.slice(11)).toEqual(['Confirmed', null, null, '', null, null, null, '2026-12-20'])
  })

  it('says who cancelled, what was paid and what they answered', () => {
    const [, row] = bookingRows([booking({
      status: 'cancelled', cancelled_by: 'guest', price_cents: 4550, payment_status: 'refund_failed', other_guests: ['ann@example.com', 'bo@example.com'],
      answers: [{ questionId: 'a', label: 'Topic', value: 'Budget' }, { questionId: 'b', label: 'Days', value: ['Mon', 'Tue'] }],
    })], 'UTC')
    expect(row[9]).toBe('ann@example.com, bo@example.com')
    expect(row[11]).toBe('Cancelled by the guest')
    expect(row[14]).toBe('Topic: Budget\nDays: Mon, Tue')
    // A request that never became a booking (D-105) wasn't cancelled.
    expect(bookingRows([booking({ status: 'cancelled', cancelled_by: 'business', needs_approval: true, approved_at: null })], 'UTC')[1][11]).toBe('Request declined')
    expect(bookingRows([booking({ status: 'cancelled', cancelled_by: 'business', needs_approval: true, approved_at: '2026-12-21T00:00:00Z' })], 'UTC')[1][11]).toBe('Cancelled by the host')
    expect(row.slice(16, 18)).toEqual(['45.50', 'refund failed'])
  })
})
