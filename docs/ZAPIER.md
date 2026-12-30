# Zapier: how to publish it

Our side is built and tried on this computer by acting as Zapier would (D-176). What's left is making the app at Zapier, which needs a Zapier account and Paul. Until then Zapier is hidden in schedulefa.st, except for the accounts in `ZAPIER_TESTERS`.

## Before you start

- schedulefa.st has to be open to everyone. Zapier doesn't accept apps that aren't launched.
- Put webhooks and this live first. Zapier's checks call the live site.
- In Vercel, set `ZAPIER_TESTERS` to your own schedulefa.st address, then redeploy. **Settings → Integrations** then shows Zapier, and you can get a key there. It's part of Pro and Team.

## Make the app

Sign in at developer.zapier.com with an address at schedulefa.st (Zapier wants an admin with one), start a new integration in the Visual Builder and enter this.

| Setting | Value |
|---|---|
| Name | schedulefa.st |
| Description | schedulefa.st is an online scheduling tool. People share a link, and others book a time with them. |
| Homepage | `https://www.schedulefa.st` |
| Logo | Square, at least 256 × 256, made from `app/public/favicon.svg` |
| Category | Scheduling & Booking |
| Intended audience | Public |

### Authentication: API Key

| Setting | Value |
|---|---|
| Field | Key `api_key`, label "Key", type Password, required |
| Field help | In schedulefa.st, open Settings → Integrations → Zapier and choose "Get a key for Zapier". |
| Test request | GET `https://www.schedulefa.st/api/v1/me` |
| Test request header | `Authorization` = `Bearer {{bundle.authData.api_key}}` |
| Connection label | `{{account}}` |

The key goes in the header, never in an address. Every request below needs the same header.

### Three triggers

All three are the type **REST Hook** and differ only in these:

| Key | Name | Noun | Description | Event |
|---|---|---|---|---|
| `new_booking` | New Booking | Booking | Triggers when someone books a time with you. | `booking.created` |
| `booking_moved` | Booking Moved | Booking | Triggers when a booking gets a new time or a new host. | `booking.moved` |
| `booking_cancelled` | Booking Cancelled | Booking | Triggers when a booking is cancelled, by the guest or by you. | `booking.cancelled` |

| Request | Value |
|---|---|
| Subscribe | POST `https://www.schedulefa.st/api/v1/hooks` with the body `url` = `{{bundle.targetUrl}}` and `event` = the event above |
| Unsubscribe | DELETE `https://www.schedulefa.st/api/v1/hooks/{{bundle.subscribeData.id}}` |
| Perform List | GET `https://www.schedulefa.st/api/v1/bookings` with `event` = the event above and `limit` = `3` |

For the sample, use what Perform List returns when nobody has booked: a made-up booking, with nobody's real details. `/help/webhooks` explains the fields.

Leave payments out. Zapier doesn't allow apps that take payments or move money. Ours only says whether a booking was paid.

## Try it

1. Connect with a key. The connection should be called by your account's name.
2. Turn on a Zap for each trigger.
3. As a guest, book a time, move it and cancel it. Each Zap should run once.
4. Turn the Zaps off. In schedulefa.st the card should stop counting them.
5. Zapier wants to see each trigger used in a Zap that's on, with a run that worked.

## Publish

Zapier reviews public apps. They'll need:

- **An account to test with**, for `integration-testing@zapier.com`, that doesn't run out and has Pro. Make it as you did for Zoom's reviewers, give it Pro, and add its address to `ZAPIER_TESTERS`. Never write its password here.
- **People using it.** Check Zapier's current rules for how many, since they change them.

Once it's published:

1. In Vercel, set `ZAPIER_OPEN` to `true` and `ZAPIER_URL` to our page at Zapier, then redeploy. It then shows for everyone.
2. Mention it on the home page, the Plan page and in support answers.

## Good to know

- A key is for one account, and hears about everyone's bookings there. That's why only owners and administrators can make one.
- When someone stops being an owner or administrator, their keys end at once and so do the Zaps using them. Another administrator can connect with their own.
- We keep only a fingerprint of a key, so a lost one can't be looked up. Make another.
- If Zapier doesn't answer for three days, we drop that Zap and email whoever connected it. Turning the Zap off and on starts it again.
- If the plan ends, Zaps that are on keep running, but new ones can't be turned on.

Zapier's own pages, read on 2026-12-29: [REST hook triggers](https://docs.zapier.com/integrations/build/hook-trigger), [API key sign-in](https://docs.zapier.com/integrations/build/apikeyauth), [what they check before publishing](https://docs.zapier.com/integrations/publish/integration-publishing-requirements).
