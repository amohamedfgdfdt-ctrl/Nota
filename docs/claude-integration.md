# Claude Code integration notes

This branch selectively integrates the useful workspace and dashboard experience from the supplied Claude Code archive while preserving the existing NOTA Phase 2 database and application contract.

## What is integrated

- A responsive signed-in workspace navigation pattern: desktop side navigation and a mobile bottom navigation bar.
- A bilingual asset dashboard with total, active and archived asset counts, plus the five most recently registered assets.
- A dashboard route at `/dashboard`.
- Arabic and English translations for the new dashboard and navigation.

## Existing functionality retained

The current `src/pages/Assets.tsx` already implements asset listing, registration, detail/edit, archive, QR rotation, file uploads and the public passport. Those flows remain connected to the current schema and are not replaced by the archive's parallel implementations.

## Database compatibility warning

Do not apply `supabase/migrations/0002_assets.sql` from the Claude archive to the current Supabase project.

The archive targets a different schema and RPC contract (for example `asset_code`, `asset_tokens`, `attachments`, `list_assets`, `asset_detail`, `public_passport` and `rotate_asset_token`). The active project uses `0002_asset_identity.sql`, including `nota_id`, `asset_qr_tokens`, `asset_attachments`, `get_public_asset_passport` and `rotate_asset_qr`.

The archive's `src/lib/assets.ts`, `AssetForm.tsx`, `AssetDetail.tsx`, `Passport.tsx`, and `0002_assets.sql` therefore must not be copied over or executed without a deliberate schema migration plan. The existing current-schema implementation is the source of truth.

## Validation

The dashboard queries the existing `assets` and `asset_categories` tables through the current API client. It does not add or modify database tables, functions, policies, buckets, secrets, or migrations.
