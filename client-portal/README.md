# Safar Saathi — Client Portal

Public-facing portal for **Safar Saathi**, a ration-relief project for
Karachi families. Families submit a ration request and receive a token
slip (e.g. `SS-1001`); donors pledge ration packages and receive a
donation code slip (e.g. `DON-2001`). The team verifies each request by
phone call first, then a home visit, before delivery.

This is one of two portals in the project — see `../admin-portal/` for
the admin side. Submissions saved here are synced into the Admin Portal
with the same token/code.

## Features

- Urdu-first UI with English and Sindhi, RTL support, dark mode
- Bottom navigation: Home, Request, Donate, Help (FAQs + Ask Saathi chat)
- Request flow: one active request per mobile number and per CNIC,
  status tracking and cancellation with a private per-request secret
- Donation flow: optional anonymous giving, no donor CNIC/address asked
- Downloadable request/donor slips (PDF/PNG) with a QR code that encodes
  only the token / donation code — never CNIC or mobile number
- Anti-spam/security: server-side rate limits and global flood cap,
  honeypot + too-fast form check, strict validation (area allowlist,
  fake mobile/CNIC rejection), hashed request secrets, brute-force
  lockout on status/cancel lookups, owner-only sync actions

## Structure

```
client/    React + TypeScript + Tailwind CSS front end
  src/App.tsx      screens (Home / Request / Donate / Help / Status)
  src/i18n.ts      Urdu / English / Sindhi strings and area list
  src/slip.ts      slip rendering (PDF/PNG download)
  src/qr.ts        QR code encoder
  src/theme.css    Emerald Trust theme (cream, deep emerald, orange)
server/    Typed server actions + database schema
  src/actions.ts   submitRequest, submitDonation, requestStatus,
                   cancelRequest, publicStats, owner-only sync actions
  src/schema.ts    requests, donations, submit_attempts tables
drizzle/   SQL migrations
```

## Notes

- Built as a Muse (Hatch) TypeScript Space: `space.json` describes the
  Space, and `@hatch/space-sdk` in `package.json` is the platform SDK.
- No real user data, passwords or secrets are included in this code.
  Example numbers in the UI (e.g. `0300-1234567`) are placeholders only.
- `client/src/assets/logo.webp` is the project logo and `icon.webp` is
  the Space icon (binary files).
