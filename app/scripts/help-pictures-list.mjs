// What each of the help center's pictures shows. `as` is which of the example person's accounts, `steps` what to do on
// the page first, and `clip` what to keep: something found with the helpers in help-pictures.mjs.

const ME = 'Maya Ellis'
const STUDIO = 'Northside Studio'
/** The page without the menu beside it. */
const page = `document.querySelector('main > div') ?? document.querySelector('main')`

/** On a booking page: a month with plenty of days left, then the third day that has times. */
const pickDay = `
  const days = () => [...document.querySelectorAll('button:not(:disabled):not([aria-disabled=true])')].filter((b) => shown(b) && /^\\d{1,2}$/.test(b.innerText.trim()));
  await until(() => days().length || document.querySelector('[aria-label*="Next Month"]'), 'the calendar');
  if (days().length < 6) { document.querySelector('[aria-label*="Next Month"]').click(); await until(() => days().length >= 6, 'next month') }
  days()[2].click(); await wait(600);
`

/** The box a guest's page is in. */
const guestCard = `[...document.querySelectorAll('main *')].find((e) => getComputedStyle(e).borderTopWidth === '1px' && e.getBoundingClientRect().height > 200)`

export const shots = [
  { name: 'event-types', as: ME, path: '/app/booking-pages', clip: page, most: 505 },
  { name: 'today', as: ME, path: '/app', width: 1280, clip: `card('Coming up')`, most: 454 },
  { name: 'your-link', as: ME, path: '/app', width: 1280, clip: `card('Or share one event type')` },
  { name: 'guest-times', path: '/maya-ellis/project-meeting', width: 1040, steps: pickDay, clip: guestCard },
]
