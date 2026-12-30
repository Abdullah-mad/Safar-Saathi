# Safar Saathi — Admin Portal

Admin portal for the **Safar Saathi** ration-request and donation project
(Karachi). The team uses it to manage ration requests and donors:
phone-call verification first, then a home visit to verify real need, then
delivery or rejection. The interface is Urdu-first with English and Sindhi,
in the Emerald Trust theme (deep green, cream, orange) with dark mode.

This is one of two portals; the public-facing side is the
[Client Portal](../client-portal/), where families submit ration requests
and donors pledge ration packages or cash. Submissions sync into this
portal as **New** requests/donations with the same token/donation code that
was printed on the client's slip.

## Features

- **Email + password admin login** — first run is a one-time account setup
  (owner only); password stored as a PBKDF2-HMAC-SHA256 hash (600,000
  iterations), sessions are random tokens stored hashed with a 3-day
  expiry, 5 failed logins lock further attempts for 30 minutes, and login
  errors never reveal whether the email exists.
- **Dashboard** — verification pipeline counts (New → Call done → Visit
  pending → Verified → Delivered / Rejected), summary stats, latest
  requests and donations, recent activity. The Requests tab count shows
  pending requests only.
- **Requests** — search/filter by status and area, full detail view
  (mobile, CNIC, address, family size, packages at 1 per 4 people),
  step-by-step status actions, reject with a required reason, team notes,
  history, CSV export.
- **Donations / Donors** — donor register with donation codes, follow-up
  status (new → contacted → collected → thanked).
- **Security** — every admin read/write requires a valid session or the
  verified owner; unauthenticated callers get nothing, not even demo data.
  Full CNIC is only returned to the authenticated admin. Public submission
  actions are rate-limited per mobile (and globally), honeypot-protected,
  and block duplicates by mobile or CNIC. All inputs are strictly
  validated server-side.
- **Demo data** — clearly labelled sample requests/donors can be loaded
  once (admin only) to try the workflow, and removed again; real records
  are never mixed into the demo label.

## Tech

- TypeScript, React 19, Tailwind CSS 4, TanStack Query, Lucide icons
- Server actions with Zod validation, Drizzle ORM over SQLite
- Built as a Muse Space (TypeScript web artifact):
  `client/` is the React app, `server/src/actions.ts` holds the typed
  server actions, `server/src/schema.ts` the database schema, and
  `drizzle/` the SQL migrations. `space.json` is the Space metadata.

## Layout

```
admin-portal/
├── client/            React app (App.tsx, i18n.ts, theme.css, …)
├── server/src/        actions.ts (API + auth + security), schema.ts (DB)
├── drizzle/           SQL migrations
├── package.json
└── space.json
```

## Data & privacy

No real data lives in this repository: no database, no admin credentials
or password hashes, no CNICs, mobile numbers, or addresses of real
families or donors. The only sample records in the code are the labelled
demo entries (fake `0300-000000x` numbers, masked CNICs). Runtime data
stays in the portal's own database, which is never committed.
