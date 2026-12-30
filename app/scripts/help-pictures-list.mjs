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

/** Opens one event type from the list, then unfolds a part of it. */
const type = (title, part) => ({
  path: '/app/booking-pages',
  steps: `const a = await until(() => [...document.querySelectorAll('main a')].find((e) => e.innerText.trim() === '${title}'), 'the event type'); location.assign(a.href); await wait(100)`,
  after: '/app/booking-pages/',
  ...(part && { then: `const s = await until(() => [...document.querySelectorAll('summary')].find((e) => e.innerText.trim().startsWith('${part}')), 'the part'); s.click(); await wait(500)`, clip: `[...document.querySelectorAll('details')].find((e) => e.innerText.trim().startsWith('${part}'))` }),
})

export const shots = [
  { name: 'event-types', as: ME, path: '/app/booking-pages', clip: page, most: 505 },
  { name: 'today', as: ME, path: '/app', width: 1280, clip: `card('Coming up')`, most: 372 },
  { name: 'your-link', as: ME, path: '/app', width: 1280, clip: `card('Or share one event type')` },
  { name: 'guest-times', path: '/maya-ellis/project-meeting', width: 1040, steps: pickDay, clip: guestCard },
  { name: 'guest-details', path: '/maya-ellis/project-meeting', width: 1040, steps: `${fillIn} fill('input[name=email]', 'ada@example.com'); fill(document.getElementById([...document.querySelectorAll('label')].find((l) => l.innerText.startsWith('What’s the project called')).htmlFor), 'Harbour café refit'); await wait(200)`, clip: guestCard, most: 640 },
  { name: 'guest-booked', path: '/maya-ellis/intro-call', width: 760, steps: `${fillIn} await press('Confirm booking', 'button'); await until(() => says('You’re booked'), 'the confirmation')`, clip: guestCard },
  { name: 'guest-manage', path: '/maya-ellis/intro-call', width: 760, steps: `${fillIn} await press('Confirm booking', 'button'); await until(() => says('You’re booked'), 'the confirmation'); const link = await until(() => says('Reschedule or cancel', 'a'), 'the way to change it'); location.assign(link.href); await wait(100)`, after: '/m/', clip: guestCard },
  { name: 'poll-answer', as: ME, path: '/app/booking-pages/polls', width: 720, steps: `const at = await until(() => document.documentElement.outerHTML.match(/\\/p\\/[\\w.-]{20,}/), 'the poll'); location.href = at[0]; await wait(100)`, after: '/p/', clip: guestCard, most: 860 },
  { name: 'event-type-form', as: ME, ...type('Project meeting'), clip: `card('Description')`, most: 640 },
  { name: 'questions', as: ME, ...type('Project meeting', 'Questions for guests'), most: 560 },
  { name: 'scheduling-rules', as: ME, ...type('Project meeting', 'Scheduling rules') },
  { name: 'embed', as: ME, ...type('Project meeting', 'Add it to your website') },
  { name: 'requests', as: ME, path: '/app', width: 1280, clip: `card('Waiting for your answer')` },
  { name: 'weekly-hours', as: ME, path: '/app/availability', clip: `card('Save hours')`, most: 620 },
  { name: 'days-off', as: ME, path: '/app/availability', width: 1100, clip: `[card('Hours for one date'), card('Nobody can book you then')]` },
  { name: 'bookings-week', as: ME, path: '/app/bookings', width: 1180, height: 1000, steps: `await press('Week', 'a, button'); await wait(1500); const next = document.querySelector('[aria-label="Next week"]'); if (next) { next.click(); await wait(1500) }`, clip: page, most: 640 },
  { name: 'book-for-a-guest', as: ME, path: '/app/bookings/new', width: 900, steps: `await press('Project meeting', 'a'); await wait(1500); await until(() => location.search, 'the times'); ${pickDay} (await until(() => [...document.querySelectorAll('main button')].filter((b) => shown(b) && /^\\d{1,2}:\\d{2}/.test(b.innerText.trim())).at(1), 'a time')).click(); await wait(500); const [name, email] = ['name', 'email'].map((n) => document.querySelector('main input[name*=' + n + ' i]')); if (name) fill(name, 'Ada Moss'); if (email) fill(email, 'ada@example.com')`, clip: page, most: 900 },
  { name: 'contact', as: ME, path: '/app/contacts', width: 1000, steps: `const a = await until(() => [...document.querySelectorAll('main a')].find((e) => e.innerText.trim() === 'Daniel Okafor'), 'the contact'); location.assign(a.href); await wait(100)`, after: '/app/contacts/', then: `fill('main textarea', 'Prefers mornings. Fitting out a café by the harbour and wants to open in the spring.'); await wait(300)`, clip: page, most: 600 },
  { name: 'reminders', as: ME, ...type('Project meeting', 'Reminder emails'), most: 560 },
  { name: 'automatic-emails', as: ME, ...type('Project meeting', 'Automatic emails'), more: `await press('Add an email'); (await until(() => [...document.querySelectorAll('[role=menuitem]')].find((e) => e.innerText.includes('Thank-you')), 'the ready-made ones')).click(); await wait(600)`, most: 620 },
  { name: 'your-color', as: STUDIO, path: '/app/settings/business', clip: `card('Pick a color') ?? card('Your color')` },
  { name: 'one-off', as: ME, path: '/app/booking-pages/one-off/new', clip: `card('At times you pick')`, most: 560 },
  { name: 'poll-results', as: ME, path: '/app/booking-pages/polls', steps: `const a = await until(() => [...document.querySelectorAll('main a')].find((e) => e.innerText.trim() === 'Planning session'), 'the poll'); location.assign(a.href); await wait(100)`, after: '/app/booking-pages/polls/', clip: `[...document.querySelectorAll('[data-slot=card], main section')].filter((e) => e.innerText.includes('Best')).at(-1)`, most: 620 },
  { name: 'times-in-an-email', as: ME, path: '/app/booking-pages', width: 1000, steps: `(await until(() => document.querySelector('[aria-label="More for Project meeting"]'), 'its menu')).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 })); await press('Times for an email', '[role=menuitem], [role=menuitem] a'); await wait(100)`, after: '/app/booking-pages/times', then: `await wait(1500); ${pickDay} const open = await until(() => { const all = [...document.querySelectorAll('[data-start]')].filter(shown); return all.length && all }, 'the times'); for (const n of [0, 0.5, 0.95]) { open[Math.floor(open.length * n)].click(); await wait(250) }`, clip: `[card('What you’ll paste'), card('Pick times for')]`, most: 900 },
  { name: 'client-links', as: ME, path: '/app/booking-pages/client-links', width: 1000, clip: page, most: 460 },
  { name: 'price', as: ME, ...type('Intro call', 'Price'), more: `fill('#price', '40'); await wait(400); if (document.querySelector('#refundCutoffHours')) fill('#refundCutoffHours', '24'); await wait(300)` },
  { name: 'packages', as: ME, path: '/app/payments/packages', width: 1000, clip: page, most: 460 },
  { name: 'payment-links', as: ME, path: '/app/payments/links', width: 1000, clip: page, most: 460 },
  { name: 'invoices', as: ME, path: '/app/payments/invoices', width: 1000, clip: page, most: 560 },
  { name: 'discount-codes', as: ME, path: '/app/payments/codes', width: 1000, clip: page, most: 520 },
  { name: 'team', as: STUDIO, path: '/app/team', width: 1000, clip: page, most: 640 },
  { name: 'hosts', as: STUDIO, ...type('Design review'), clip: `[...document.querySelectorAll('[data-slot=card], main section, main fieldset')].filter((e) => e.innerText.includes('Who hosts?')).at(-1)`, most: 700 },
  { name: 'group-page', path: '/northside-studio/design', width: 900, clip: guestCard, most: 560 },
  { name: 'template', as: STUDIO, path: '/app/booking-pages/templates/new', clip: `[card('Who gets it'), card('What stays the same for everyone')]`, most: 700 },
  { name: 'routing-rules', as: STUDIO, path: '/app/booking-pages/forms', steps: `const a = await until(() => [...document.querySelectorAll('main a')].find((e) => e.innerText.trim() === 'Start here'), 'the form'); location.assign(a.href); await wait(100)`, after: '/app/booking-pages/forms/', clip: `[...document.querySelectorAll('[data-slot=card], main section')].filter((e) => e.innerText.includes('Where guests go')).at(-1)`, most: 700 },
  { name: 'analytics', as: ME, path: '/app/analytics', width: 1100, clip: page, most: 712 },
]
