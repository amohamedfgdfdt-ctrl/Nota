# Phase 1: Brand and foundation

## Scope
In: logo and design tokens, project structure, database foundation with Row Level Security,
email + password authentication with account recovery, Arabic (RTL) and English (LTR),
landing page, sign up, log in, password reset, account settings.

Out (later phases): asset registration, QR codes, passports, service records, provider
document upload and review, ownership transfer, employee invitations, admin dashboard,
notifications, payments.

## Database changes (`supabase/migrations/0001_foundation.sql`)
| Table | Purpose | Client access |
|---|---|---|
| profiles | one per auth user (the `users` entity) | read own; edit name and language |
| organizations | business accounts | members read; owner/admin rename |
| organization_members | who belongs, with role | members read; no client writes |
| providers | provider profile and status | owner reads; edits only while unverified or rejected; never status |
| platform_admins | NOTA staff | none |
| audit_logs | append-only history | admins read |

A database trigger creates these rows when an account is created. It treats sign-up
metadata as untrusted: it can never make an admin or a verified provider.

`account_type` records what the person chose at sign-up. It grants nothing by itself:
permissions come from membership and provider rows.

## User flows
1. Sign up (individual, business or provider) -> confirm email -> log in -> account.
2. Log in -> account. Sessions refresh automatically.
3. Forgot password -> email link -> choose a new password.
4. Switch language from any page; direction, fonts and dates follow.
5. Edit display name; log out.

## Acceptance criteria
- [ ] A user cannot read or change another user's profile, organization or provider.
- [ ] A user cannot set their own provider status or make themselves admin.
- [ ] Audit entries cannot be edited or deleted, including by the server role.
- [ ] Every interface string exists in both languages.
- [ ] No page scrolls sideways at 360 px in either direction.
- [ ] Every button does something; unavailable features have no buttons.
- [ ] Against a real Supabase project: confirmation and recovery emails arrive and work.
- [ ] Tested on a physical Android phone.
