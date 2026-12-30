# Safar Saathi

**Smarter Routes, Faster Relief, More Lives Helped.**

Safar Saathi is a ration-request and donation system for families in Karachi, built Urdu-first with English and Sindhi support.

## Portals

- **`client-portal/`** — the public-facing portal for families and donors.
  - Home, Request, Donate, Help
  - Ration request with token slip (QR code, PDF/PNG download)
  - Donation pledge with donation-code slip (QR code, PDF/PNG download)
  - Verification-first flow: the team calls first, then visits the home to verify, then delivers or rejects
  - One active request at a time, cancel with reason
  - Dark mode, animations, Ask Saathi chat
- **`admin-portal/`** — the team-only portal (email/password login).
  - Dashboard with verification pipeline counts
  - Requests: New → Phone Call → Home Visit → Verified → Delivered / Rejected
  - Donations with donor codes and contact status
  - Pending-only request count, dark mode, animations

## How it works

1. A family submits a ration request in the Client Portal and receives a token slip.
2. The team calls the family, then visits their home to verify real need.
3. If verified, the ration package is delivered; otherwise the request is rejected.
4. Donors pledge packages in the Client Portal; the team contacts them using the mobile number provided.

Packages are decided by the team: **1 monthly package for every 4 family members**.

## Privacy & security

- Family names, mobile numbers, CNICs, and addresses are never public.
- Slip QR codes encode only the token / donation code — no CNIC or mobile number.
- Donors are never asked for CNIC, location, or full address, and can stay anonymous.
- Rate limiting, bot protection, duplicate blocking, and login lockout are built in.
- No real user data, passwords, or secrets are stored in this repository.

## Tech

TypeScript, React, Drizzle ORM (SQLite), Bun. Each portal has its own README with details.
