# NOTA Phase 3 — Provider verification and service history

Status: implementation in progress on `feature/phase-3-provider-network`. The migration is additive and has not yet been applied to the production Supabase database.

## Implemented in this branch

- Provider application form and bilingual provider center.
- Private evidence bucket and metadata registration RPC.
- Admin-only provider review RPC with approve, reject, and request-more-information decisions.
- Provider status history.
- Explicit asset-owner consent for a verified provider, including revocation and optional expiry.
- Separate consent scope for public service summaries; the default grant allows private service records only.
- Provider access is limited to a small authorized-asset list; it does not grant direct access to the full asset row or private attachments.
- Provider-attributed service record creation.
- Append-only service records and append-only amendment records.
- Public passport returns only explicitly public service summaries and source attribution.
- Arabic and English copy and UI routes for provider applications, provider review, and service record creation.

## Security model

- Direct client writes to Phase 3 tables are revoked; writes use authenticated RPCs.
- Provider status changes require the existing platform-admin helper.
- A provider must be verified and have a current, non-revoked, non-expired asset authorization with the service-record scope.
- Publishing a public service summary requires the additional `service_record_public_summary` scope, granted explicitly by the asset owner.
- Owners can revoke access.
- Service records and amendments cannot be updated or deleted through ordinary database operations.
- Public passport output excludes contact details, evidence paths, private descriptions, internal IDs, and private notes.
- Verification identifies the record source and provider status at creation; it is not a guarantee of repair quality or diagnostic accuracy.

The first platform administrator is provisioned out-of-band by the project owner. See [admin bootstrap](admin-bootstrap.md); public sign-up cannot grant admin privileges.

## Remaining before production

1. Review the SQL migration and keep the disposable PostgreSQL CI suite green; this branch now exercises application, evidence, approval, consent, revocation, append-only history, and public-summary visibility.
2. Apply the additive migration to the target Supabase project only after review.
3. Configure the Supabase Storage bucket policy and verify private evidence uploads and signed reads with real user roles.
4. Add evidence-file review links to the admin screen and test them with a real platform-admin account.
5. Repeat provider application, approval, owner consent, revocation, service record, and public passport checks against real Supabase roles before enabling the feature for users.
6. Add rate limiting and notification delivery for provider review decisions.
7. Complete legal/privacy review before collecting real provider documents or contact information.

## Known boundaries

- The provider service directory currently exposes only provider ID, display name, and provider kind to authenticated users.
- The initial application UI supports one evidence file per submission; the database supports multiple evidence records.
- Amendment data is retained as an immutable correction payload. A future presentation layer should display amendment history alongside the original record without rewriting it.
- Admin route visibility is not an authorization boundary; the database RPC and RLS remain authoritative.
