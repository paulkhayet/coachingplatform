import type { Section } from './guides'

export const account: Section = {
  id: 'account',
  title: 'Analytics, account and plan',
  about: 'See how your pages are doing, and look after your account.',
  guides: [
    {
      name: 'webhooks',
      title: 'Webhooks',
      description: 'Tell your own software when something is booked, moved or cancelled.',
      words: 'api developer integration automation signature secret json payload endpoint',
      needs: 'webhooks',
      own: true,
      body: `
Add a webhook in **Settings → Integrations**. We send a signed message to your address each time something is booked, moved or cancelled, and try again if it doesn’t arrive.
`,
    },
  ],
}
