import type { Metadata } from 'next'
import Link from 'next/link'
import { ACCOUNT_PATH, DELETE_ACCOUNT_PATH } from '@/lib/settings-paths'
import { CONTACT_EMAIL, OPERATOR, POLICIES_UPDATED } from '@/lib/site'

export const metadata: Metadata = { title: 'Privacy Policy' }

export default function PrivacyPage() {
  const email = <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
  return (
    <article>
      <h1>Privacy Policy</h1>
      <p className="text-muted-foreground text-sm">Last updated {POLICIES_UPDATED}</p>

      <p>
        schedulefa.st is an online scheduling tool. People who use it (“hosts”) share a link, and others (“guests”) use that link to book
        time with them. It is operated by {OPERATOR} (“we”, “us”). This policy explains what information we collect at www.schedulefa.st,
        how we use it, and the choices you have.
      </p>

      <h2>Who is responsible for what</h2>
      <p>
        For people who sign up for schedulefa.st, we decide how account information is used. For information about the people who book with
        a host, the host decides what to ask and why, and we process it on the host’s behalf to provide the service. If you booked with
        someone through schedulefa.st, they are your first point of contact about your information. You can also contact us, and we will
        pass your request to them.
      </p>

      <h2>Information we collect</h2>
      <h3>About hosts</h3>
      <ul>
        <li><strong>Account information:</strong> your name, email address and, if you choose one, a password. Passwords are stored only as secure hashes by our authentication provider; we never see them.</li>
        <li><strong>Your booking page:</strong> your name, link, time zone and event types, and anything else you choose to show on it, such as a photo, logo or description. Your booking page is public by design. If you’re on a team, its owner or administrators can let guests choose who they meet, which shows them your name and photo.</li>
        <li><strong>Your availability:</strong> your weekly hours and days off, so guests can only book when you are free.</li>
        <li><strong>Information from Google, if you choose “Continue with Google”:</strong> your name, email address and profile picture from your Google account’s basic profile. Signing in with Google does not give us access to your Gmail, Google Drive, Google Calendar or contacts.</li>
        <li><strong>Google Calendar, only if you connect it:</strong> the times your selected calendars are busy (not what your events are), the names of your calendars so you can choose which to use, and the events schedulefa.st itself adds for your bookings. See “Google user data” below.</li>
        <li><strong>Zoom, only if you connect it:</strong> your Zoom account’s user ID and email address, and access tokens (stored encrypted) that let us create, move and delete a meeting for each booking that uses Zoom. We do not access your recordings, chats or other meetings.</li>
        <li><strong>Payments to us:</strong> which plan you have, what you paid and when, and whether it was refunded. Card details are handled by Stripe; we never see or store full card numbers.</li>
      </ul>

      <h3>About guests</h3>
      <ul>
        <li><strong>Booking details:</strong> your name and email address, your time zone, the time you booked, your phone number if the booking is a phone call, your answers to the host’s questions, and a note if you add one. The host can see all of this, and can mark that you didn’t come.</li>
        <li><strong>Forms before booking:</strong> some hosts ask a few questions first, to send you to the right meeting. The host gets your answers, and your name and email address if they ask for them, when you press Continue, even if you don’t book afterwards.</li>
        <li><strong>Answering a poll:</strong> a host can send you a link to say which of a few times you can make. The host and their team get your name, email address, time zone and answers. Other people who answer see how many can make each time, not who.</li>
        <li><strong>If a host adds you:</strong> a host can book a time for you, or make you a private link to book with. To do that, they give us your name and email address, and your phone number if it’s a phone call.</li>
        <li><strong>People you bring:</strong> if you add someone else to a booking, their email address. We use it to send them the invitation and any changes, and the host can see it.</li>
        <li><strong>Visits to booking pages:</strong> when you open a host’s booking page, we count the visit: which page, when, the website or campaign that sent you (such as “Instagram”), and whether you chose a time or booked. To count you only once a day, we compare a scrambled form of your IP address and browser type, and delete it after about a day. We don’t save anything in your browser for this. Hosts see totals, not who visited. If you book, the visit is linked to your booking so those totals are right.</li>
        <li><strong>A host’s notes:</strong> a host can keep private notes about people who have booked with them. Only that host and their team can read these. To see what a host has written about you, or have it removed, ask the host, or ask us.</li>
        <li><strong>A host’s own Google Analytics or Meta Pixel:</strong> a host can choose to measure visits to their booking pages with their own Google Analytics or Meta account. Google or Meta then receives which booking page you opened and when, the campaign or website that sent you, whether you booked, and what your browser always shares, such as your IP address and browser type. They never receive your name, email address, phone number, answers or private links from us. In most countries, including those in the European Union and the UK, nothing is shared unless you say yes on the page. Elsewhere, and any time you change your mind, use “Privacy choices” at the bottom of the page. If your browser sends a Global Privacy Control signal, we treat it as a no. The host decides to use these tools, and is responsible for what they do with the results.</li>
        <li><strong>A host’s own software:</strong> a host can have us send each booking to software they use, such as a customer list. It gets what’s in the booking: your name, contact details, answers and the time. The host chooses that software, and its own privacy policy applies. We keep a copy only until it has been delivered, or for up to four days.</li>
        <li><strong>Payments to a host:</strong> if you pay for a booking, a package of sessions or anything else a host charges for, the payment is made to the host through Stripe. We receive the payment’s status, not your card details. Without a booking, we keep your name, email address, what you bought, what you paid and any discount code you used, and the host sees them too. If a host sends you an invoice, we keep what’s on it and share it with Stripe, so you can pay it there.</li>
      </ul>

      <h3>From everyone</h3>
      <ul>
        <li><strong>Messages you send us</strong>, for example through the contact form: your name, email address and message.</li>
        <li><strong>Cookies:</strong> cookies that keep you signed in, remember which of your accounts is open, and let you see the booking you just made or change your answer to a poll. If you choose light or dark mode, your browser remembers that too. We don’t use advertising or tracking cookies ourselves, and we don’t follow you across other websites, so “Do Not Track” signals change nothing here. If a host uses Google Analytics on their booking pages, your browser also remembers your answer about it and, if you agree, an ID for that host.</li>
        <li><strong>Visits to our own pages:</strong> when you open our home or sign-up page without being signed in, we count the visit the same way as one to a booking page: when, the website or campaign that sent you, and whether you opened the sign-up page. If you make an account that day, we link it to the visit, so we know how people find us.</li>
        <li><strong>Technical information:</strong> standard server logs (such as IP address, browser type and the time of a request) used to run and secure the service. To limit spam, we count recent bookings and messages against a scrambled form of the sender’s IP address or email address, and delete those counts within about a day.</li>
      </ul>

      <h2>How we use information</h2>
      <ul>
        <li>To provide the service: show booking pages, prevent double-booking, add bookings to calendars and create meeting links.</li>
        <li>To show hosts how many people visit their booking pages, where they come from and how many book.</li>
        <li>To see how schedulefa.st is doing: how many people visit and sign up, how far they get in setting up their page, and how many bookings and purchases are made. For this we look at accounts and totals, not at who a guest is or what a booking is about.</li>
        <li>To send emails about bookings to hosts and guests: confirmations, reminders, changes, cancellations and links to book with. Hosts can also have emails sent to their guests in their own words, such as a thank-you after a meeting. Guests can stop the ones sent after a meeting, and we keep their address on that host’s account so they stay stopped.</li>
        <li>To send emails you need, such as confirming your email address, sign-in and password links, and warnings that a calendar or other connection has stopped working.</li>
        <li>To take payment for paid plans.</li>
        <li>To keep the service secure, respond when you contact us, and fix problems.</li>
      </ul>
      <p>We do not sell personal information, we do not use it for advertising, and we do not use it to train AI models. (A host’s own Google Analytics or Meta Pixel, described above, is the host’s choice, and Meta’s is mostly used for ads.) We don’t make automated decisions about people that have legal or similarly serious effects.</p>

      <h2>Google user data</h2>
      <p>
        When you sign in with Google, we receive only your basic profile (name, email address and profile picture). We use it only to create
        your account and sign you in.
      </p>
      <p>If you connect Google Calendar, schedulefa.st:</p>
      <ul>
        <li><strong>Reads busy times</strong> from the calendars you select, so guests can’t book over existing commitments. We see only that a time is busy, not the event’s title, attendees or details, and we don’t save these busy times. We check them when availability is shown, keep them in memory for up to a minute so pages load quickly, and check them again when a booking is made.</li>
        <li><strong>Reads the list of your calendars</strong> (names and IDs), so you can choose which calendars to check and which one receives bookings.</li>
        <li><strong>Adds, updates and removes events for bookings made in schedulefa.st</strong>, on a calendar you own and choose, with a Google Meet link when you ask for one. We never read, change or delete other events.</li>
        <li><strong>Stores</strong> the email address and account ID of each Google account you connect, the calendars you chose, and an access token for it, which is encrypted. We also store the ID and Google Meet link of each event we add, so we can update it.</li>
      </ul>
      <p>
        Google user data is used only to provide these features to the person who connected it. We do not sell it, share it with anyone except
        the service providers listed below who help us run schedulefa.st, use it for advertising, or use it to train AI models, and no person
        at schedulefa.st reads it unless you ask us to for support or the law requires it. Of those providers, Supabase stores Google
        Calendar data, Vercel processes it while running the website, and Resend sends the emails that carry Google Meet links. If you add a webhook, the software you chose for it gets the
        Google Meet link of each booking too. Our use of
        information received from Google APIs adheres to the{' '}
        <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">Google API Services User Data Policy</a>,
        including the Limited Use requirements.
      </p>
      <p>
        We keep Google Calendar data until you disconnect Google Calendar in Settings → Integrations, or delete your account. Either one
        revokes our access and deletes the Google account’s email address and ID, your calendar choices and the token straight away. If you
        only disconnect, the ID and Google Meet link of each event we added stay with that booking, so your guests can still join. You can
        also ask us to delete your Google data by emailing {email}.
      </p>

      <h2>Who can see information</h2>
      <p>
        Your booking page can be seen by anyone with the link. Your bookings can be seen only by you or, on a business account, by the
        members of that business, whose roles limit what each person sees. A guest’s booking can be viewed and changed by anyone who has the
        private link in their confirmation email, so please don’t forward it. The same goes for a private link a host made for you: whoever
        has it can see your upcoming bookings made with it, and book in your name.
      </p>
      <p>We use a small number of service providers that process information on our behalf, only to run schedulefa.st:</p>
      <ul>
        <li><strong>Supabase</strong>, for our database, sign-in and file storage.</li>
        <li><strong>Vercel</strong>, for hosting the website.</li>
        <li><strong>Resend</strong>, to send emails.</li>
        <li><strong>Google</strong>, when a host connects Google Calendar.</li>
        <li><strong>Zoom</strong>, when a host connects Zoom.</li>
        <li><strong>Stripe</strong>, to process payments to us for paid plans, and payments guests make to hosts.</li>
      </ul>
      <p>We may also disclose information if the law requires it, or to protect the safety of people or the service.</p>
      <p>
        If someone else takes over running schedulefa.st, information would move to them so the service can continue, and this policy would
        still apply to it. We would tell account holders first, and pass on Google user data only with the consent of the person it belongs to.
      </p>

      <h2>Where information is stored and how it is protected</h2>
      <p>
        Information is stored in the United States. It is encrypted in transit (HTTPS), and our database is encrypted at rest. Connection
        tokens for Google and Zoom are encrypted again before we save them. Each account can see only its own data, and only the photos and logos shown on booking pages are public. No service can promise
        perfect security. If a breach affects your information, we will tell you as the law requires.
      </p>

      <h2>How long we keep information</h2>
      <p>
        We keep information while the account it belongs to is active, so hosts keep their booking history. When you delete your account, your
        account, booking pages, bookings and uploaded files are deleted straight away, and copies in our backups are gone within 30 days.
        If you were on someone else’s team, that team keeps the bookings you hosted for it, without your name or email address.
        Events we added to your Google Calendar stay there, because they are yours. If you disconnect Zoom, or remove schedulefa.st in Zoom,
        your Zoom user ID, email address and access tokens are deleted straight away. Meetings already made stay in your Zoom account, and
        their links stay on those bookings so your guests can still join. Stripe keeps payment records for as long as the law
        requires.
      </p>
      <p>We keep counts of visits to booking pages and our own pages for about two years, to compare one year with the next.</p>
      <p>
        If you write to us, we keep your message so we can follow up, until it is no longer needed or you ask us to delete it. Deleting an
        account doesn’t delete messages sent through the contact form.
      </p>

      <h2>Your choices</h2>
      <ul>
        <li><strong>Hosts</strong> can download their bookings and delete their account at any time in <Link href={ACCOUNT_PATH}>Settings → Account</Link>, or on the <Link href={DELETE_ACCOUNT_PATH}>delete your account</Link> page if they never finished setting up, and disconnect Google Calendar and Zoom in Settings → Integrations. If you signed in with Google, you can also remove our access from your <a href="https://myaccount.google.com/connections" target="_blank" rel="noreferrer">Google account settings</a>.</li>
        <li><strong>Guests</strong> can reschedule or cancel from their confirmation email, and can ask the host, or us, to access, correct or delete their details.</li>
        <li><strong>Anyone</strong> can ask us to access, correct, export or delete their information by emailing {email}. We reply within 30 days, and may first check that the request really comes from you.</li>
      </ul>

      <h2>If you are in the European Union, the UK or a similar place</h2>
      <p>The law there asks us to say why we are allowed to use your information. We rely on:</p>
      <ul>
        <li><strong>our agreement with you</strong>, to run your account, bookings and payments;</li>
        <li><strong>your consent</strong>, to connect Google Calendar or Zoom, which you can withdraw by disconnecting them;</li>
        <li><strong>our legitimate interests</strong>, to keep the service secure, prevent spam, fix problems, answer messages, count visits to booking pages for hosts, and see how schedulefa.st is used;</li>
        <li><strong>the law</strong>, when it requires us to keep or disclose something.</li>
      </ul>
      <p>
        For guests’ booking details, the host decides the reason. Your information is processed in the United States, where privacy laws may
        differ from those where you live. As well as the choices above, you can ask us to limit how we use your information, object to it, or
        give you a copy to take elsewhere, and you can complain to your local data protection authority.
      </p>

      <h2>If you are in California or another US state with a privacy law</h2>
      <p>
        We don’t sell personal information or share it for targeted advertising, and haven’t done so. You can ask what we have about you, and
        ask us to correct or delete it, by emailing {email}. Someone you authorize can ask for you. We won’t treat you differently for asking.
      </p>

      <h2>Children</h2>
      <p>
        schedulefa.st accounts are for adults, and children under 13 do not use schedulefa.st directly. If a booking includes information
        about a child, such as a name, a parent or guardian can ask the host, or us, to review or delete it.
      </p>

      <h2>Changes to this policy</h2>
      <p>
        If we change this policy, we will update the date above. If the changes are significant, we will let account holders know by email
        before they take effect.
      </p>

      <h2>Contact</h2>
      <p>Questions about this policy or your information: {email}.</p>
    </article>
  )
}
