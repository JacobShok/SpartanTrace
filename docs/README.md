# SpartanTrace

**CMPE 126 Software Engineering Final Project**  
**Team Members:** Yusuf Shaikh, Jacob Shakeri, Ziyad Shaikh, Jagvir Singh

SpartanTrace is a San José State University (SJSU) lost-and-found web application built with React, TypeScript, Tailwind CSS, and Supabase (PostgreSQL and Auth).

## Features

- **Finders:** Report found items with validation and a review summary before publishing, edit active listings, review incoming ownership claims, message claimants, accept a claimant, and confirm item return.
- **Lookers:** Search active listings by keyword (sorted by relevance or newest), filter by category, campus location, and date found, submit ownership claims with private direct messaging, and set lost-item match alerts.
- **Accounts & Security:** Single-step `@sjsu.edu` sign-in redirecting through Google OAuth to SJSU Okta SSO, 30-minute inactivity session timeout, and database-enforced row-level security (RLS).
- **Administration:** Review reported listings, messages, and accounts, resolve reports with reasons, remove violating content, suspend or restore accounts, and inspect a read-only audit log.

## Getting Started

Requires **Node.js 24+** and a Supabase project configured with the app schema.

```sh
npm install
cp docs/.env.example .env
# Add your VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env
npm run dev
```

For full database, Auth, and Edge Function setup instructions, see [SUPABASE_SETUP.md](SUPABASE_SETUP.md).

## Scripts & Testing

```sh
npm run typecheck   # TypeScript check across app and tests
npm test            # Unit and PostgreSQL (PGlite) database/RLS tests
npm run test:e2e    # End-to-end browser workflow tests (Playwright)
npm run build       # Production build
```

## Project Structure

- `src/` — React frontend (components, context providers, database service, types, utilities)
- `supabase/` — PostgreSQL schema, migrations, and config
- `scripts/` — Supabase readiness check and deployment package helpers
- `tests/` — Vitest unit/database tests and Playwright end-to-end tests
- `docs/` — Documentation ([CMPE 126 - Final Package.pdf](CMPE%20126%20-%20Final%20Package.pdf), [SUPABASE_SETUP.md](SUPABASE_SETUP.md), and `.env.example`)
