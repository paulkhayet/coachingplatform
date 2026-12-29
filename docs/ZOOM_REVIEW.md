# Zoom approval: what to send and in what order

Until Zoom approves schedulefa.st, only the Zoom account that owns the app can connect it. Everyone else needs Zoom's review first. We go straight for the normal public review. Beta sharing needs Zoom's approval too, asks for more security documents and only lasts weeks (D-140).

| What Zoom needs | Where it stands |
|---|---|
| The four permissions, and nothing extra | Done on Zoom |
| Guide to adding, using and removing the app | Done: `/help/zoom` |
| Support page with hours and reply time | Done: `/support` |
| A way for reviewers to see Zoom while it's hidden | Done: `ZOOM_TESTERS` |
| Pictures, cover image and diagram | Done: `docs/zoom` |
| Text for every form | Below |
| Production form | Filled in. The EU is off for now |
| Production details in Vercel | Done on 2026-12-28 |
| Tried with a real Zoom account | Done on 2026-12-28, on the live site: booking, rescheduling, cancelling, a real call with the waiting room, removing the app in Zoom and connecting again |
| Reviewers' account | Made on 2026-12-28, with a free Pro license |
| Submit | Done. In functional review since 2026-12-29. Zoom says reviews are taking longer than usual |

## Steps

1. **Put the pages Zoom links to live.** Done on 2026-12-26.
2. **Fill in Zoom's Production pages** from the answers below. Done.
3. **Paul: switch the live site to the Production details.** Done on 2026-12-28. Never paste them in chat.
   - On Zoom's Production tab, copy the client ID and client secret from Basic information, and the secret token from Features → Access.
   - In Vercel, for Production, put them in `ZOOM_CLIENT_ID`, `ZOOM_CLIENT_SECRET` and `ZOOM_WEBHOOK_SECRET_TOKEN`, then redeploy.
   - Back on Features → Access, set the event notification endpoint to `https://www.schedulefa.st/api/zoom/webhook` and validate it. This only works after the redeploy, because Zoom signs its check with the Production token.
   - If Zoom was already connected on the live site, connect it again. The old connection was made with the Development details.
4. **Paul: make the reviewers' account.** Sign up on the live site with an address you can open, such as your own with `+zoom` before the @, and a password used nowhere else. It needs Pro. Add the address to `ZOOM_TESTERS` in Vercel and redeploy.
5. **Try it on the live site with your own Zoom account.** Done on 2026-12-28. In Zoom, Beta Test → Add App Now adds the Production app to your account without a review. Then follow the test plan below.
6. **Verify the domain** `schedulefa.st`, with the `zoom-domain-verification` tag on the home page (`app/src/app/page.tsx`).
7. **Submit.** Done by Paul. Paul reads and accepts Zoom's developer agreement each time.
8. **Regenerate the Development secret token** (Development → Access), once step 3 is done.

While it's in review, keep the reviewers' account, its password and Pro as they are, keep its address in `ZOOM_TESTERS`, and don't change the app's Production pages on Zoom.

Watch for Zoom's notes: they appear in a speech bubble on the app's page. Answering one means submitting again. Many apps need more than one round.

## After Zoom approves it

1. In Vercel, set `ZOOM_OPEN` to `true` for Production, then redeploy. Zoom then shows for everyone, and the home page mentions it.
2. Check the permissions before changing what the app does with Zoom. A new one needs another review.

## Decisions for Paul

- **European Union: off for the first submission, then on.** Decided on 2026-12-28, so that everyone else isn't kept waiting for a D-U-N-S number. To add it later, Paul turns on App listing → EU & discoverability → Available in the EU, fills it in, because it asks for bank and identity details, and submits again.
  - Shown to everyone on Zoom's listing: business name, address, phone number and email. Zoom checks that the name matches the privacy policy, which says Paul Khayet.
  - Kept private by Zoom: the bank's name, the last 4 digits of the account, a trade register number, an identity document, and a statement that the app follows EU rules.
  - The trade register number can be a D-U-N-S number, which is free from Dun & Bradstreet. If it isn't here when the rest is ready, submit with the EU off, then turn it on and submit again.
- **Listed or unlisted.** Both get the same review. Suggested: listed, so people searching Zoom's marketplace can find it.
- **Support hours.** The support page says Monday to Friday, 9 AM to 5 PM Pacific, with an answer within 2 business days. Change `SUPPORT` in `app/src/lib/site.ts` if that isn't right.

## App listing

- **App name:** schedulefa.st
- **Company name:** Paul Khayet, the name in the privacy policy and terms. Zoom checks that they match.
- **Icon:** `app/public/brand/app-icon-512.png` for light mode, `docs/zoom/icon-dark-mode.png` for dark mode
- **Cover image:** `docs/zoom/cover.png`
- **Gallery, in this order:** the four numbered pictures in `docs/zoom`
- **Adding your app:** From your site. Landing URL `https://www.schedulefa.st/help/zoom`. It can't be "From Marketplace", because connecting has to start in schedulefa.st.
- **On other app marketplaces:** No
- **Category:** Scheduling
- **Industry:** Other, because any kind of business can use it

**Short description** (120 of 150 characters)

> Share your booking link. When someone picks a time, they get a Zoom meeting made on your account, just for that booking.

**Long description**

> schedulefa.st is an online scheduling tool. You share a link, people pick a time when you're free, and everyone gets the details by email.
>
> Connect your Zoom account and each booking gets its own Zoom meeting, so there are no links to copy and no two guests share a room.
>
> What it does with Zoom:
> - Creates a scheduled meeting on your account when someone books, with the waiting room on
> - Sends the join link to you and your guest in the confirmation
> - Moves the meeting when you or your guest reschedule
> - Deletes the meeting when the booking is cancelled
> - Puts everyone who books the same group event in one meeting
>
> Each person on a team connects their own Zoom account, and their bookings use it.
>
> It only touches meetings it created. It can't see your other meetings, recordings or chats.
>
> You need a schedulefa.st account on Pro or Team, which are one-time payments, and a free or paid Zoom account.
>
> schedulefa.st is made and run by Paul Khayet in the United States.

**Links**

| Field | Address |
|---|---|
| Privacy policy | `https://www.schedulefa.st/privacy` (tick the box about people's rights: the policy covers them) |
| Terms of use | `https://www.schedulefa.st/terms` |
| Support | `https://www.schedulefa.st/support` |
| Documentation | `https://www.schedulefa.st/help/zoom` |
| Configure | `https://www.schedulefa.st/app/settings/integrations` |

## Permissions

Replaces the saved text, which still talks about coaching and tutoring.

> schedulefa.st is a scheduling app: people share a booking link and guests pick an open time. All four scopes are needed for one feature, a Zoom meeting for each booking on the host's own account.
>
> meeting:write:meeting: when a guest books an event type set to Zoom, we create one scheduled meeting. We store its meeting ID and join link with the booking, and send the join link to the host and the guest.
>
> meeting:update:meeting: when the host or guest reschedules, we change that meeting's time. Nothing new is stored.
>
> meeting:delete:meeting: when the booking is cancelled, we delete that meeting.
>
> user:read:user: once, when the host connects, we read their Zoom user ID and email address. We show the email so they know which account is connected, and use the ID to delete their data when Zoom tells us they removed the app.
>
> Stored: the Zoom user ID and email address, the meeting ID and join link (in a database encrypted at rest), and OAuth access and refresh tokens (also encrypted by our app with AES-256-GCM, using a key kept outside the database). When the host disconnects or removes the app, the user ID, email and tokens are deleted straight away. We don't read other meetings, recordings, transcripts or chats, and we don't sell this data or use it for ads or AI training.

## Technical design

**Technology stack**

> TypeScript, React and Next.js, running on Vercel in the United States. Supabase provides the Postgres database (United States) and sign-in. Drizzle ORM and postgres.js for database access, Zod for checking input. Resend sends email. Stripe takes payments and gets no Zoom data. Google Calendar is optional: if the host connects it, the event we add carries the join link.
>
> Zoom is called from our server only, over HTTPS, with no Zoom SDK. OAuth: /oauth/authorize, /oauth/token, /oauth/revoke. API: GET /v2/users/me, POST /v2/users/me/meetings, PATCH /v2/meetings/{meetingId}, DELETE /v2/meetings/{meetingId}. Event: app_deauthorized.

**Diagram:** `docs/zoom/architecture.png`

| Question | Answer | Why |
|---|---|---|
| Secure development process (SSDLC)? | No | We test and review changes, but have no written process to send as evidence |
| SAST or DAST scans? | No | None are run |
| Outside penetration testing? | No | None done |
| TLS 1.2 or above only? | Yes | Checked on the live site on 2026-12-26: 1.0 and 1.1 are refused |
| Checks x-zm-signature? | Yes | Every event is checked against the secret token, and refused if it's more than 5 minutes old |
| Stores Zoom user data or tokens? | Yes | Listed under Permissions above |

**How stored data is protected**

> In a Supabase Postgres database in the United States, which is encrypted at rest. OAuth access and refresh tokens are also encrypted by our app with AES-256-GCM before they are saved, using a key kept outside the database. Tokens are in a separate table that only our server can read. A signed-in user can only read their own Zoom connection, never the tokens. When someone disconnects Zoom or removes the app, their Zoom user ID, email and tokens are deleted straight away.

Zoom's documentation says scan results and the written process aren't required for publication, only for beta sharing. Reviewers can still ask.

## Test plan

Goes in "Release notes for app reviewer". Put the reviewers' sign-in under "Test account and credentials" on Zoom's form, never in this file: this project is public.

> schedulefa.st gives each booking its own Zoom meeting on the host's account. There are two roles. The host has the account under Test account and credentials, which has a Pro plan. The guest needs no account.
>
> Zoom is only shown to this account until the app is approved, so please use it instead of signing up for a new one.
>
> 1. Connect (user:read:user). Go to https://www.schedulefa.st/sign-in and sign in. Open Settings, then Integrations. Under Zoom, choose Connect Zoom and approve it with your own Zoom account. You come back to a card that says Connected, with your Zoom email.
>
> 2. Set up an event type. Open Event types, then New event type. Name it "Zoom review", set Where to Zoom, and choose Create event type. Choose Open page to see what guests see.
>
> 3. Book (meeting:write:meeting). In a private window, open that page, pick a day and time, and enter a name and an email address you can open. The confirmation shows a Zoom link. In Zoom, under Meetings, there is a new meeting at that time with the waiting room on.
>
> 4. Reschedule (meeting:update:meeting). In the guest's confirmation email, use the link to pick another time. The same meeting in Zoom moves, and its link stays the same.
>
> 5. Cancel (meeting:delete:meeting). From the same link, cancel the booking. The meeting is gone from Zoom.
>
> 6. Remove the app. Either choose Disconnect Zoom in Settings, Integrations, or remove schedulefa.st in the Zoom App Marketplace. Refresh Settings, Integrations: the card offers Connect Zoom again. We have deleted the Zoom user ID, email and tokens.
>
> 7. Add it again. Choose Connect Zoom once more. New bookings get links again.
>
> User guide: https://www.schedulefa.st/help/zoom. Support: https://www.schedulefa.st/support.
