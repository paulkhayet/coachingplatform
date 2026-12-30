import type { Section } from './guides'

export const guests: Section = {
  id: 'guests',
  title: 'For guests',
  about: 'You’ve been sent a link to book a time with someone. You don’t need an account.',
  guests: true,
  guides: [
    {
      name: 'book-a-time',
      title: 'Book a time',
      description: 'Pick a time from the link you were sent.',
      words: 'schedule appointment calendar invitee reserve slot time zone make booking',
      related: ['change-a-booking', 'no-email', 'pay-for-a-booking'],
      body: `
1. Open the link. If it shows several things to book, choose one.
2. Pick a day. The highlighted days have open times.
3. Pick a time.
4. Fill in your name and email, and answer anything you’re asked.
5. Choose **Confirm booking**.

You’ll see **You’re booked**, and an email with the details is on its way.

![The booking form: your name, your email and a couple of questions, with the time you picked beside them](guest-details)

![The page after booking: You’re booked, the date and time, and buttons to add it to a calendar](guest-booked)

## Check the time zone

Times are shown on your own clock, taken from your device. It’s written under the calendar. If you’ll be somewhere else on the day, choose it and pick another time zone.

## Put it on your calendar

Use **Add to calendar** on the page you see after booking. The confirmation email also has a file that adds the meeting to any calendar. If you use Google Calendar, you may get an invitation there as well.

## What else you may see

- **How long do you need?** You choose the length first, and the open times change with it.
- **Who would you like to meet?** You can choose a person, or **Anyone free** for the most times.
- **Bring others**: add the email addresses of anyone coming with you. They get the invitation, and hear about any changes.
- **Send request**: this host answers each booking first. [Waiting for an answer](#waiting-for-an-answer) says what happens.
- **Continue to pay**: this one costs something. Read [Paying, receipts and refunds](/help/pay-for-a-booking).

## Waiting for an answer

If the button says **Send request**, you aren’t booked yet. We hold the time and email you when the host decides. That’s within 3 days, and always before the meeting. You aren’t charged unless they accept.

## If something isn’t right

### There are no open times

Look at the next month, with the arrow above the calendar. If you can choose a length or a person, try another. If there’s still nothing, ask the person who sent you the link.

### The time was just taken

Someone else booked it while you were filling in the form. Your answers are still there. Pick another time.

### You already have the most upcoming bookings one person can have here

You can have three upcoming bookings of the same kind with one host. Once one has happened, you can book again. If you need more, ask your host for a link of your own.
`,
    },
    {
      name: 'change-a-booking',
      title: 'Move or cancel a booking',
      description: 'Use the button in your confirmation email.',
      words: 'reschedule change postpone cancel edit booking appointment different time',
      related: ['pay-for-a-booking', 'no-email'],
      body: `
1. Open your confirmation email. Its subject starts with “Booked:”.
2. Choose **Reschedule or cancel**.
3. To move it, choose **Reschedule**, pick a new time and choose **Confirm new time**.
4. To cancel it, choose **Cancel this booking**, then **Yes, cancel it**.

Your host hears about it straight away, and so does anyone you added. You both get a new email.

![A guest’s own booking page, with the time, where to meet, and buttons to reschedule or cancel](guest-manage)

You can do this until the meeting starts. The button works from any of our emails about that booking, on any device.

## Good to know

- Cancelling can’t be undone, but you can book again if there’s still a time.
- Your host may have a cancellation policy. If they do, it’s on the booking page and in your emails.
- If you paid, the page says whether you’ll get your money back before you cancel.
- If you’re in a group session, you can cancel your place but not move it. Cancel, then book another time.
- Changed your mind about a request the host hasn’t answered? Choose **Take back this request**.

## If something isn’t right

### There’s no button to move it

Some bookings can only be cancelled, such as a group session or a time your host agreed to especially. Reply to your confirmation email to ask for another time.

### You can’t find the email

Read [I didn’t get the email](/help/no-email). If you still can’t find it, contact your host. They can move or cancel it for you.
`,
    },
    {
      name: 'pay-for-a-booking',
      title: 'Paying, receipts and refunds',
      description: 'What happens to your money when a booking costs something.',
      words: 'pay card payment stripe receipt refund money back charge discount code invoice',
      related: ['change-a-booking', 'book-a-time'],
      body: `
1. Pick a time and fill in your details. The price is on the button.
2. Choose **Continue to pay**. A secure page run by Stripe opens.
3. Type your card there and pay.

You’re booked once you’ve paid. We hold the time for 30 minutes while you do. If you close the page without paying, nothing is charged and the time opens up again.

Your money goes to your host, not to us. We never see your card number.

## Use a discount code

Choose **Have a discount code?** under your details, type it and choose **Apply**. You’ll see the new price before you pay.

## Get your money back

- If your host cancels, you get all of it back.
- If you cancel, it depends on how early. Each host sets how many hours before the start you can cancel and be refunded. It’s on the booking page before you pay, and on the page where you cancel.

A refund goes back to the same card. It usually takes 5 to 10 business days to show up.

## Receipts

Your confirmation email says what you paid. If you bought a package or used a payment link, you get an email with a receipt. For a tax receipt or an invoice, reply to that email to ask your host.

## If the host answers bookings first

You don’t pay when you send the request. If the host accepts, we email you a link to pay, and hold the time for up to a day. You’re booked once you’ve paid.

## If something isn’t right

### You paid but it doesn’t say you’re booked

It can take a few seconds. Leave the page open and it updates by itself. You’ll get an email either way.

### You were charged and don’t recognize it

The name on your card statement is your host’s business. If you’re still not sure, [ask us](/support).
`,
    },
    {
      name: 'answer-a-poll',
      title: 'Answer a poll',
      description: 'Say which of a few times you can make.',
      words: 'poll vote doodle survey availability which times group find a time',
      related: ['book-a-time', 'your-details'],
      body: `
1. Open the link you were sent.
2. Tick every time you can make. The more you tick, the easier it is to find one that suits everyone.
3. If none of them suit you, choose **None of these work for me**.
4. Add your name and email, then choose **Send my answer**.

![A poll with four times to choose from, showing how many people can make each one](poll-answer)

Nothing is booked yet. Your host picks a time once people have answered, and we email you the details if you’re coming.

## Change your answer

Open the same link on the same device and choose **Change my answer**. On another device, answer again with the same email address, and your new answer takes the place of the old one.

## Who sees what you said

Your host and their team see your name, email and answers. Everyone else only sees how many people can make each time.
`,
    },
    {
      name: 'no-email',
      title: 'I didn’t get the email',
      description: 'Where your confirmation may be, and what to do without it.',
      words: 'missing confirmation spam junk not received lost link email never arrived',
      related: ['change-a-booking', 'book-a-time'],
      body: `
1. Wait a few minutes, then look in your spam or junk folder. In Gmail, look under Promotions and Updates too.
2. Search your email for the host’s name, or for “schedulefa.st”.
3. Check that the booking went through. If the last page you saw said **You’re booked**, it did.
4. Ask your host. They can see your booking and the address you typed, and can change the time or cancel it for you.

If you find it in spam, mark it “not spam” so the next ones reach you.

## Other reasons

- The address had a typo. Your host can see what you typed.
- You sent a request. The first email says the host still has to answer.
- You didn’t finish paying, so nothing was booked.
- Your work email blocks messages from new senders. Ask your IT team to allow schedulefa.st.

## If you just need to join the meeting

The link is on the page you saw after booking, if that tab is still open. Otherwise, contact your host.
`,
    },
    {
      name: 'your-details',
      title: 'What the host sees about you',
      description: 'What we pass on when you book, and what we don’t.',
      words: 'privacy personal data gdpr information share delete my data tracking cookies emails stop unsubscribe',
      related: ['book-a-time', 'answer-a-poll'],
      body: `
When you book, your host sees:

- Your name and email address
- Your phone number, if they asked for it
- The time you booked, and your time zone
- Your answers to their questions, and any note you add
- The email addresses of anyone you bring
- What you paid, but never your card number

If your host is part of a team, their colleagues may see it too.

## What a host can add

They can mark that you didn’t come, and keep private notes about people who’ve booked with them. To see those or have them removed, ask your host, or [ask us](/support).

## Before you book

Hosts see how many people opened their page, not who. Some hosts use Google Analytics or Meta Pixel on their pages. Where the law needs it, the page asks you first. Those never get your name, email or answers from us.

## Stop emails sent after a meeting

A host can have emails sent after you’ve met, like a thank-you. At the bottom of each one is **Stop these emails**. You’ll still get confirmations and reminders for anything you book.

## Have your details deleted

Ask the host you booked with, since it’s their record. If you can’t reach them, [ask us](/support). The [Privacy Policy](/privacy) has all of this in full.
`,
    },
  ],
}
