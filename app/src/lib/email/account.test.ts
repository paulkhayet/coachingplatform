import { describe, expect, it } from 'vitest'
import { accountEmails } from './account'

describe('account emails for Supabase (D-132)', () => {
  // After changing how emails look, `npx vitest run --project unit -u` saves these again. Then paste them into Supabase.
  it.each(accountEmails)('$name is the one saved in docs/emails', async ({ name, html }) => {
    await expect(html).toMatchFileSnapshot(`../../../../docs/emails/${name}.html`)
  })

  it.each(accountEmails)('$name only asks Supabase for the two things its link needs', ({ html }) => {
    expect(html.match(/\{\{.*?\}\}/g)).toEqual(['{{ .SiteURL }}', '{{ .TokenHash }}'])
  })

  it('links to where each one leads', () => {
    const links = accountEmails.map(({ html }) => html.match(/<a href="([^"]+)"/)![1].replaceAll('&amp;', '&'))
    const start = '{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type='
    expect(links).toEqual([`${start}email&next=/onboarding`, `${start}email`, `${start}recovery&next=/reset-password`])
  })
})
