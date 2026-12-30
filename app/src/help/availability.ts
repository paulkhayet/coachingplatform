import type { Section } from './guides'

export const availability: Section = {
  id: 'availability',
  title: 'Availability and calendars',
  about: 'When people can book you, and the calendars and video calls that go with it.',
  guides: [
    {
      name: 'zoom',
      title: 'Zoom',
      description: 'Give each booking its own Zoom link, and remove Zoom again.',
      words: 'zoom video call meeting link connect disconnect remove waiting room reconnect',
      needs: 'zoom',
      own: true,
      body: `
Connect Zoom in **Settings → Integrations**, then set an event type’s **Where** to **Zoom**. Each booking gets its own Zoom meeting.
`,
    },
  ],
}
