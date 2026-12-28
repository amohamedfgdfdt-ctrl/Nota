# NOTA: Every Asset Has a Record

NOTA is a bilingual Universal Asset Identity Network. This repository contains the original Phase 1 account/organization/provider foundation plus the Phase 2 asset identity implementation.

## Run locally

1. Install dependencies: `npm install`
2. Create a Supabase project and apply migrations in order:
   - `supabase/migrations/0001_foundation.sql`
   - `supabase/migrations/0002_asset_identity.sql`
3. Copy `.env.example` to `.env` and set `SUPABASE_URL` and `SUPABASE_ANON_KEY` (the public anon key only; never use a service-role or secret key in the browser).
4. Configure Supabase Auth Site URL and redirect URLs for `/login` and `/reset`.
5. Run `npm run dev`, or `npm run build` and deploy the contents of `dist/`.

The build writes a catch-all `_redirects` file for Netlify/Cloudflare Pages-style SPA hosting. Configure equivalent route fallback behavior on other static hosts so `/assets/...` and `/p/...` resolve to `index.html`.

## Available commands

- `npm run dev` — build and serve a local preview.
- `npm run build` — production build.
- `npm run typecheck` — TypeScript check.
- `npm test` — unit tests.
- `npm run test:db` — isolated PostgreSQL migration and RLS tests (requires `pg_config`, `initdb`, `pg_ctl`, and `psql`).
- `python3 tests/e2e.py` — browser tests (requires Playwright and the app build).

## Phase documentation

- `docs/phase-1.md` — original account and organization foundation.
- `docs/audit.md` — repository audit and what was/was not present in Phase 1.
- `docs/implementation-report.md` — delivered changes and exact verification blockers.
- `docs/phase-2.md` — asset identity, QR/passport security boundaries, setup, and verification status.
- `docs/brand.md` — brand decisions.
- `docs/roadmap.md` — next implementation phases.

## Current scope

Implemented in code: bilingual landing/auth/account foundation, asset categories and registration, permanent NOTA IDs, owner/org asset access, QR generation/rotation, public passport allow-list, private document storage, optional public images, asset editing/archive, and asset event history.

Not implemented yet: provider verification workflow, provider-authored service history, two-party ownership transfer, marketplace, payments, and admin workflows for those later functions. Do not present these as working features.

## Important security notes

- New assets are private by default. Public passport visibility is an explicit registration choice.
- Images selected in the dedicated Images field for a public asset are in a public bucket, and copied/cached URLs may remain accessible outside NOTA. Publication choice is therefore immutable in this release. Images or scans selected in the Documents field stay private.
- Public passport data is returned by a dedicated allow-listed RPC, not direct anonymous table access. Private serials and documents are excluded. Storage paths use the public NOTA ID rather than the internal database UUID.
- Raw QR tokens are returned once; only SHA-256 digests are stored. QR rotation invalidates the old token.
- Asset ownership is stored separately from the immutable asset identity. A private QR resolves only for a signed-in current owner or organization member; it does not reveal an internal ID to anonymous visitors or transfer ownership.
- The existing custom Supabase REST/Auth client persists sessions in localStorage. This remains a pre-production security concern; assess XSS exposure and replace it with the official Supabase SDK/session strategy before launch.
- A real Supabase project, email flows, storage policy behavior, physical Android device, backup/restore, monitoring, rate limiting, and production security have not been verified as part of this artifact build.


## Production authentication configuration

For the GitHub Pages deployment, set the Supabase Auth Site URL to:

`https://amohamedfgdfdt-ctrl.github.io/Nota/`

Add the same URL and the application's hash-route callback URLs to the Auth redirect allow list. The app now builds email confirmation and QR passport links against this canonical production URL instead of the browser's current localhost origin.

The default Supabase Auth email sender is not branded as NOTA. A branded sender requires configuring a custom SMTP provider and verifying the sender domain; do not put SMTP credentials in the repository or frontend.
