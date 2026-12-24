import postgres from 'postgres'
import { describe, expect, it } from 'vitest'
import { connectionReport, encryptedUrl } from './encrypted-url.mjs'

const remote = 'postgresql://postgres.ref:pa%3Aword@aws-0-us-east-1.pooler.supabase.com:6543/postgres'

describe('encrypting the database connection (D-081)', () => {
  it('requires encryption, in a form the driver understands', async () => {
    expect(encryptedUrl(remote)).toBe(`${remote}?sslmode=require`)
    expect(encryptedUrl(`${remote}?application_name=x`)).toBe(`${remote}?application_name=x&sslmode=require`)
    // Nothing connects until a query runs.
    const { options } = postgres(encryptedUrl(remote))
    expect(options.ssl).toBe('require')
    expect(options.pass).toBe('pa:word')
    // Left to itself, the driver doesn't encrypt. If that ever changes, this isn't needed.
    expect(postgres(remote).options.ssl).toBe(false)
  })

  it('leaves a database on this computer, and an address that already says, alone', () => {
    for (const url of ['postgres://postgres@localhost:55432/sf_test', 'postgres://postgres:postgres@127.0.0.1:5432/x', 'postgres://postgres@[::1]:5432/x', `${remote}?sslmode=verify-full`, '']) {
      expect(encryptedUrl(url)).toBe(url)
    }
    // A remote host can't pass for a local one.
    expect(encryptedUrl('postgres://localhost:pw@db.example.com/x')).toContain('sslmode=require')
    expect(encryptedUrl('postgres://u:pw@localhost.example.com/x')).toContain('sslmode=require')
  })
})

describe('what a deploy says about the connection', () => {
  // As the deploy script does it: through the driver, so this is what will really happen.
  const report = (url: string) => connectionReport(postgres(encryptedUrl(url)).options)

  it('is happy with the shared pooler and required encryption', () => {
    expect(report(remote)).toEqual({ summary: 'port 6543, encryption required', warnings: [] })
    expect(report(`${remote}?sslmode=verify-full`).warnings).toEqual([])
  })

  it('warns about the wrong port and missing encryption', () => {
    expect(report(remote.replace('6543', '5432'))).toMatchObject({ summary: 'port 5432, encryption required', warnings: [expect.stringContaining('6543')] })
    expect(report(remote.replace(':6543', '')).summary).toBe('port 5432, encryption required')
    expect(report(`${remote}?sslmode=disable`)).toMatchObject({ summary: 'port 6543, not encrypted', warnings: [expect.stringContaining('sslmode')] })
    expect(report(`${remote}?sslmode=prefer`)).toMatchObject({ summary: 'port 6543, encrypted only if the server offers it', warnings: [expect.stringContaining('sslmode')] })
  })

  it('never repeats any of the address', () => {
    // The "/" ends the host early, so the driver takes 9182, from the password, for the port.
    const { summary, warnings } = report('postgresql://postgres.ref:9182/secret@aws-0-us-east-1.pooler.supabase.com:6543/postgres')
    expect(summary).toBe('not port 6543 or 5432, encryption required')
    expect([summary, ...warnings].join()).not.toMatch(/9182|secret|postgres\.ref|supabase\.com/)
  })
})
