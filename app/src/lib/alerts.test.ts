import { DrizzleQueryError } from 'drizzle-orm/errors'
import { describe, expect, it } from 'vitest'
import { alertEmail, failure, isNoise, kindOfPage, sameProblem, withoutPrivate } from './alerts'

const BOOKING = 'f96e07d0-b7d0-4b13-bf30-278ff521fe43'

describe('what an alert says (D-143)', () => {
  it('leaves out people, links and keys', () => {
    for (const [said, kept] of [
      ['Could not email gus.o’neil+x@example.co.uk today', 'Could not email [email] today'],
      ['to=<gus@example.com>', 'to=<[email]>'],
      ['GET https://api.example.com/v1/me?access_token=abc123 failed', 'GET https://api.example.com/… failed'],
      ['Call +44 20 7946 0123 or (415) 555-0132', 'Call [number] or ([number]'],
      ['invalid input syntax for type uuid: "Gus O’Neil"', 'invalid input syntax for type uuid: "…"'],
      // Put together here, so nothing that searches our code for keys takes it for one.
      [`Bearer ${['sk', 'live', 'Not4RealKey'.repeat(3)].join('_')}`, 'Bearer [key]'],
      ['Invalid API Key provided: sk_live_*********************abcd', 'Invalid API Key provided: [key]'],
      ['token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U', 'token [key]'],
      [`manage /m/${BOOKING}.YHwE2daLKYtbtz6GVHMot5CLCMK5of0xk4BGGk5AolM`, `manage /m/${BOOKING}.[key]`],
    ]) expect(withoutPrivate(said)).toBe(kept)
  })

  it('keeps what helps to find it', () => {
    for (const text of [`Finishing a change to booking ${BOOKING} failed`, 'duplicate key value violates unique constraint "booking_pages_business_slug_key"', 'Zoom token request failed: 500 server_error', 'connect ECONNREFUSED'])
      expect(withoutPrivate(text)).toBe(text)
  })

  it('never repeats what a query was given', () => {
    const cause = Object.assign(new Error('duplicate key value violates unique constraint "bookings_pkey"'), { name: 'PostgresError', code: '23505', detail: 'Key (guest_email)=(gus@example.com) already exists.' })
    const f = failure('Booking failed', new DrizzleQueryError('insert into "bookings" ("guest_name") values ($1)', ['Gus O’Neil', 'gus@example.com'], cause))
    expect(f).toEqual({ what: 'Booking failed', where: undefined, name: 'PostgresError', message: 'duplicate key value violates unique constraint "bookings_pkey"', code: '23505' })
    // Even without the database's own error.
    const bare = failure('Booking failed', new DrizzleQueryError('select 1', ['Gus O’Neil'], undefined as never))
    expect(JSON.stringify(bare)).not.toContain('Gus')
  })

  it('takes anything that can be thrown', () => {
    for (const thrown of [undefined, null, 'just text', 42, {}, { message: 5 }]) expect(failure('It failed', thrown)).toMatchObject({ what: 'It failed', name: 'Error' })
    expect(failure('It failed', 'just text').message).toBe('just text')
    expect(failure('It failed', new Error('x'.repeat(5000))).message).toHaveLength(300)
    expect(failure('A page failed', Object.assign(new Error('no'), { digest: '1234' }), '/b/[business]')).toMatchObject({ reference: '1234', where: '/b/[business]' })
  })

  it('knows the same problem when it sees it again', () => {
    const at = (id: string, status = 500, where = '/m/[token]') => sameProblem(failure(`Finishing booking ${id} failed`, new Error(`Zoom said ${status}`), where))
    expect(at(BOOKING)).toBe(at('00000000-0000-4000-8000-000000000001', 503))
    expect(at(BOOKING)).not.toBe(at(BOOKING, 500, '/c/[token]'))
    expect(sameProblem(failure('A'))).not.toBe(sameProblem(failure('B')))
  })

  it('writes an email that says what, where and when we’d hear again', () => {
    const now = new Date('2027-01-05T20:00:00Z')
    const once = alertEmail(failure('Booking failed', new TypeError('x is not a function'), '/[business]/[page]'), { hours: 6, now })
    expect(once.subject).toBe('Something failed: Booking failed')
    for (const part of ['Booking failed', 'Where: /[business]/[page]', 'x is not a function (TypeError)', 'Jan 5, 2027', '12:00:00', 'for 6 hours']) expect(once.text).toContain(part)
    expect(once.text).not.toContain('keeps trying')
    const more = alertEmail(failure('Zoom failed'), { times: 3, hours: 6, last: true, now })
    expect(more.text).toContain('It has failed 3 times in the last 6 hours.')
    expect(more.text).toContain('This is the last alert today')
    expect(alertEmail(failure('A <b>bold</b> one'), { hours: 6, now }).html).not.toContain('<b>')
  })

  it('isn’t bothered by what nobody can act on', () => {
    for (const error of [new DOMException('The operation was aborted', 'AbortError'), new Error('aborted'), new Error('Failed to find Server Action "x". This request might be from an older or newer deployment.'), new Error('Failed to load chunk /_next/static/x.js')]) expect(isNoise(error)).toBe(true)
    for (const error of [new Error('Refund aborted by Stripe'), new TypeError('fetch failed'), undefined, null, 'text']) expect(isNoise(error)).toBe(false)
  })

  it('names the kind of page, never its address', () => {
    for (const [path, kind] of [
      ['/', '/'], ['/support', '/support'], ['/help/zoom', '/help'], ['/m/secret.token?done=moved', '/m/[token]'], ['/c/secret', '/c/[token]'], ['/s/secret', '/s/[token]'], ['/p/secret', '/p/[token]'], ['/o/secret', '/o/[token]'], ['/o/paid/secret', '/o/[token]'], ['/o/invoice/secret', '/o/[token]'],
      ['/gus-oneil', '/[business]'], ['/gus-oneil/intro?name=Gus', '/[business]/[page]'], ['/gus-oneil/intro/booked/x', '/[business]/[page]'], ['/embed/gus/intro', '/embed/[business]/[page]'],
      [`/app/bookings/${BOOKING}`, '/app/bookings/[id]'], ['/sign-in#access_token=abc', '/sign-in'],
    ]) expect(kindOfPage(path)).toBe(kind)
  })
})
