# NOTA Phase 2 — Universal Asset Identity

Status: implementation added to the Phase 1 codebase. A real Supabase project has not been configured or exercised in this environment, so deployment and backend behavior remain unverified.

## Included in this phase

- Universal category catalogue: vehicles, electronics, home appliances, furniture, industrial equipment, machinery, and other assets.
- Asset registration through a database RPC, with a permanent random NOTA identifier (128 random bits) and an ownership row created in the same transaction.
- Personal ownership or organization ownership. Organization registration is restricted to organization owners and admins.
- Optional brand, model, manufacturer reference/serial, purchase date, and description. The registration UI gives category-specific guidance for the reference/serial field.
- QR token creation and rotation. A raw opaque token is returned once; the database stores only its SHA-256 digest. Rotating a QR immediately revokes the previous token. A private QR resolves to the full asset page only for a currently authorized owner or organization member.
- Public passport RPC with an explicit field allow-list. It returns only a non-identifying current-ownership status, never owner identifiers, serial numbers, private files, or internal database IDs. Private and archived assets return no public passport.
- Separate public-image and private-file Storage buckets. Client-side Storage objects cannot be overwritten or deleted; upload new files under new paths. Supporting documents stay in private storage and are opened using short-lived signed URLs. Photos chosen in the dedicated Images field are public only when the asset passport is explicitly public; image scans selected in the Documents field stay private. Storage paths use the public NOTA ID, not the internal database UUID.
- Owner/org access policies, immutable identity and publication choice, append-only asset events, archive action, asset search/filter, asset details, and bilingual UI routes.
- QR generation is performed in the browser using the `qrcode` package; tokens are not sent to a third-party QR service.

## Database installation

1. Create a Supabase project and configure Auth.
2. Apply migrations in order:
   - `supabase/migrations/0001_foundation.sql`
   - `supabase/migrations/0002_asset_identity.sql`
3. Copy `.env.example` to `.env` and set only the project URL and public anon key.
4. Install dependencies and run the application as described in the root README.

Never apply `supabase/tests/00_supabase_stub.sql` to Supabase. It exists only to emulate a small part of Supabase for local SQL tests.

## Public visibility and privacy behavior

- New assets are private by default.
- A public passport requires an explicit opt-in during registration.
- Serial numbers and supporting documents are never included in the public passport.
- Public passport images are stored in a public Storage bucket. Public object URLs can be copied or cached outside NOTA. For that reason, publication choice is immutable after registration in this implementation; do not upload images that should remain private.
- The public passport is an allow-listed RPC endpoint. Anonymous users have no direct table access to assets, owners, QR tokens, attachments, or events.
- An authenticated current owner can scan a private QR and open the private asset page. Other users cannot resolve its internal ID.
- QR scanning is informational only and never performs an ownership transfer.

## Important boundaries / not yet in this phase

- Provider verification workflows and provider-authored service records (the public passport currently states that no provider service history has been shared).
- Two-party ownership transfer and dispute handling.
- Fine-grained per-asset staff permissions. Current organization membership grants read access to its assets; only organization owners/admins can edit or upload. Providers have no asset access until an explicit provider authorization workflow is implemented.
- Editable public/private visibility after registration (intentionally immutable while public images use a public bucket).
- Admin review console, notifications, terms/privacy screens, rate limiting for public QR endpoints, and duplicate-asset review.
- Replacing the small custom REST/Auth client with the official `@supabase/supabase-js` SDK.

These remain explicit follow-up work. No Marketplace, payments, AI, blockchain, IoT, or microservices were added.

## Test and verification status

The repository now includes `supabase/tests/02_asset_identity_test.sql` for the intended database checks (ownership isolation, opaque token storage, scoped Storage uploads, anonymous table denial, private QR access, public/private passport behavior, QR rotation, archive behavior, immutable identifiers/publication, and append-only events).

This environment did not contain PostgreSQL server binaries (`initdb`, `pg_ctl`, or `psql`), so the SQL migration/test suite could not be executed here. The dependency installation attempt timed out, so npm build, TypeScript type-check, unit tests, and browser E2E tests were also not executed. Do not interpret the presence of test files as successful test results.

Before real-user data is used, run the checks in an environment with dependencies and a Supabase project, review the SQL with a database administrator, and verify storage policies, backups, session storage/XSS exposure, rate limits, consent, and applicable privacy/legal obligations.
