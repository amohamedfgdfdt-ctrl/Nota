# Repository audit — NOTA Phase 1 baseline

The project was inspected before changes. The ZIP contained a React + TypeScript application, an esbuild/Tailwind build script, a small custom History API router, a lightweight custom Supabase Auth/PostgREST client, bilingual dictionaries, and one foundation SQL migration.

## What Phase 1 already contained

- Profiles and account types.
- Organizations and organization memberships.
- Provider profile records and a non-self-service verification status field.
- Platform-admin foundation and append-only `audit_logs`.
- Initial RLS policies and auth-user creation trigger.
- Sign-up, sign-in, recovery, account settings, and a landing page.
- Unit tests, SQL policy tests, and a browser E2E harness.

## What was not present in Phase 1

- Asset categories or an asset table.
- Permanent NOTA asset IDs.
- Asset ownership rows and asset-specific access rules.
- QR token storage/rotation.
- Digital asset passport RPC.
- Asset attachment metadata or Storage bucket policies.
- Asset history / append-only asset events.
- Provider-authored service history or two-party ownership transfer.

The supplied `nota-preview.html` was treated as a visual reference, not application source. The separate NOTA MVP archive was a client-side demonstration and was not used as the backend or source-of-truth architecture.

## Architecture observations retained as explicit caveats

- The current browser application uses a small custom Supabase REST/Auth client rather than `@supabase/supabase-js`.
- The build uses esbuild + Tailwind's compiler rather than Vite.
- The application stores the session in localStorage. This is an inherited pre-production concern because successful script injection could expose session tokens.
- No Supabase project credentials were included with the input files. No live database or storage service could be tested.

The Phase 2 implementation extends the existing codebase instead of replacing it. See `phase-2.md` for the implemented scope, deliberate omissions, and test blockers.
