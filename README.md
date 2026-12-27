# schedulefa.st

A scheduling tool: people share a link, and others use it to book time with them. It covers event types, availability, Google Calendar, Google Meet and Zoom, payments through the host’s own Stripe account, and teams.

It began as software for coaching businesses. Those features are gone from the app (D-136), but the early planning documents, the prototype and the landing site below still describe them.

## What's in this repository

| Folder | What it is | Run it |
| --- | --- | --- |
| [`docs/`](docs) | Planning documents: [product plan and decision log](docs/PRODUCT_PLAN.md), [product spec](docs/PRODUCT_SPEC.md), [tech stack](docs/TECH_STACK.md), [development roadmap](docs/ROADMAP.md), [competitive analysis](docs/COMPETITIVE_ANALYSIS.md) | — |
| [`app/`](app) | The production app (in progress): Next.js, Supabase and Drizzle, with sign-up, business onboarding and row-level security | See [`app/README.md`](app/README.md) — needs a Supabase project |
| [`platform/`](platform) | Clickable product prototype covering every surface in the spec, with business rules running in the browser on sample data | `npm --prefix platform install` then `npm --prefix platform run dev` → http://localhost:5174 |
| [`landing/`](landing) | Pre-launch marketing site with an early-access waitlist | `npm --prefix landing start` → http://localhost:4173 |

All three need Node.js 20 or later.

## Status

- **Planning:** decisions D-001 to D-052 are confirmed in the product plan. The spec marks everything else as proposed or open.
- **Prototype:** a demo, not a production app. There's no backend; data lives in the browser, and Stripe, Zoom, Google, DocuSeal, SMS and AI drafting are simulated. See [`platform/README.md`](platform/README.md).
- **Production app:** phase 1 (foundation) of the [roadmap](docs/ROADMAP.md) is built; it needs a Supabase project to run.
- **Production stack:** Next.js on Vercel, Supabase (Postgres, Auth, Storage, jobs), Stripe Connect and Billing, DocuSeal Cloud, Resend, Twilio, and the OpenAI API. See [`docs/TECH_STACK.md`](docs/TECH_STACK.md).
