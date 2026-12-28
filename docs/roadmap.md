# NOTA roadmap

## Phase 1 — Account and organization foundation

Implemented in `0001_foundation.sql`: profiles, organizations, organization membership, provider profiles, platform-admin foundation, audit log, and baseline RLS.

## Phase 2 — Universal Asset Identity

Implementation added in `0002_asset_identity.sql` and the React application:
- Universal asset categories and asset registration.
- Permanent random NOTA identifiers.
- Separate personal/organization ownership records.
- Opaque QR token creation and rotation (digest stored only).
- Public passport allow-list RPC and private file storage.
- Asset list, search, category filter, detail/edit/archive, and append-only asset events.
- Arabic/English UI with RTL/LTR support.

The SQL, build, and browser tests still need to be run in an environment with dependencies and PostgreSQL/Supabase available. See `docs/phase-2.md` for known boundaries.

## Phase 3 — Provider verification and service history

Status: implementation in progress on `feature/phase-3-provider-network`; migration and UI are under review and are not yet deployed.

- Provider application and evidence collection.
- NOTA-admin review and provider status transitions on trusted server-side paths.
- Provider authorization/consent to access a specific asset.
- Provider-attributed service records and append-only amendments.
- Distinguish owner-submitted information from provider-originated records; verification means source attribution, not a guarantee of repair quality.

## Phase 4 — Ownership transfer

- Two-party owner approval.
- Transactional closure of the current owner row and creation of the next owner row.
- Pending, accepted, rejected, expired, and cancelled transfer states.
- Dispute and recovery process.
- QR scan remains informational and never transfers ownership on its own.

## Phase 5 — Organization operations and launch readiness

- Staff roles and granular permissions.
- Admin console, notifications, privacy/terms, audit review.
- Rate limiting and abuse detection for public QR endpoints.
- Backup/restore drills, monitoring, operational runbooks, and regional legal/privacy review.

Out of scope for the current MVP: AI, blockchain, IoT, payments, Marketplace, and microservices.
