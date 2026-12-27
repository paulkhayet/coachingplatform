import { RESET_PASSWORD_PATH } from '@/lib/recent-sign-in'
import { letterHtml, type Letter } from './layout'

// The emails about an account (D-132). Supabase writes and sends these, so the app never does: account.test.ts
// saves them in docs/emails, and they're pasted into Supabase from there. {{ … }} is filled in by Supabase.

const link = (query: string) => `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&${query}`

const letters: Record<string, Letter> = {
  'confirm-sign-up': {
    heading: 'Confirm your email',
    paragraphs: ['You’re almost there. Confirm that this is your email address to finish setting up your account.'],
    action: { label: 'Confirm email', url: link('type=email&next=/onboarding') },
    footer: 'The link works once and expires soon. If you didn’t sign up for schedulefa.st, you can ignore this email.',
  },
  'sign-in-link': {
    heading: 'Sign in to schedulefa.st',
    paragraphs: ['Here’s the sign-in link you asked for. You won’t need your password.'],
    action: { label: 'Sign in', url: link('type=email') },
    footer: 'The link works once and expires soon. If you didn’t ask for it, you can ignore this email.',
  },
  'reset-password': {
    heading: 'Choose a new password',
    paragraphs: ['We got a request to change the password for your schedulefa.st account.'],
    action: { label: 'Choose a new password', url: link(`type=recovery&next=${RESET_PASSWORD_PATH}`) },
    footer: 'The link works once and expires soon. If you didn’t ask for this, ignore this email and your password stays the same.',
  },
}

export const accountEmails = Object.entries(letters).map(([name, letter]) => ({ name, html: `${letterHtml(letter)}\n` }))
