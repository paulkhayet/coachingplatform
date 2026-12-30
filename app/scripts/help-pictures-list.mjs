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

/** On a booking page: a time, then the guest's details. */
const fillIn = `${pickDay}
  (await until(() => [...document.querySelectorAll('button')].filter((b) => shown(b) && /^\\d{1,2}:\\d{2}/.test(b.innerText.trim())).at(1), 'a time')).click();
  await until(() => document.querySelector('input[name=name]'), 'the form');
  fill('input[name=name]', 'Ada Moss'); fill('input[name=email]', 'ada' + Date.now().toString().slice(-6) + '@example.com');
  if (document.querySelector('input[type=tel]')) fill('input[type=tel]', '+44 20 7946 0123');
`

export const shots = [
  { name: 'event-types', as: ME, path: '/app/booking-pages', clip: page, most: 505 },
  { name: 'today', as: ME, path: '/app', width: 1280, clip: `card('Coming up')`, most: 372 },
  { name: 'your-link', as: ME, path: '/app', width: 1280, clip: `card('Or share one event type')` },
  { name: 'guest-times', path: '/maya-ellis/project-meeting', width: 1040, steps: pickDay, clip: guestCard },
  { name: 'guest-details', path: '/maya-ellis/project-meeting', width: 1040, steps: `${fillIn} fill('input[name=email]', 'ada@example.com'); fill(document.getElementById([...document.querySelectorAll('label')].find((l) => l.innerText.startsWith('What’s the project called')).htmlFor), 'Harbour café refit'); await wait(200)`, clip: guestCard, most: 640 },
  { name: 'guest-booked', path: '/maya-ellis/intro-call', width: 760, steps: `${fillIn} await press('Confirm booking', 'button'); await until(() => says('You’re booked'), 'the confirmation')`, clip: guestCard },
  { name: 'guest-manage', path: '/maya-ellis/intro-call', width: 760, steps: `${fillIn} await press('Confirm booking', 'button'); await until(() => says('You’re booked'), 'the confirmation'); const link = await until(() => says('Reschedule or cancel', 'a'), 'the way to change it'); location.assign(link.href); await wait(100)`, after: '/m/', clip: guestCard },
  { name: 'poll-answer', as: ME, path: '/app/booking-pages/polls', width: 720, steps: `const at = await until(() => document.documentElement.outerHTML.match(/\\/p\\/[\\w.-]{20,}/), 'the poll'); location.href = at[0]; await wait(100)`, after: '/p/', clip: guestCard, most: 860 },
]
