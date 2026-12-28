# First platform administrator bootstrap

The first NOTA platform administrator must be provisioned by the Supabase project owner through the SQL Editor. There is intentionally no public sign-up path that can grant platform-admin privileges.

1. Sign up for NOTA with the account that will own platform administration, then confirm the email address.
2. In Supabase SQL Editor, identify that exact account:
   ```sql
   select id, email, created_at
   from auth.users
   order by created_at;
   ```
3. Verify the account belongs to the project owner. Copy its UUID and insert only that UUID:
   ```sql
   insert into public.platform_admins (user_id)
   values ('<CONFIRMED_AUTH_USER_UUID>')
   on conflict (user_id) do nothing;
   ```
4. Verify the row exists:
   ```sql
   select count(*) as platform_admin_count
   from public.platform_admins;
   ```
5. Sign out and back in to refresh the session, then open `/admin/providers`. The provider-review navigation item is shown only when the authenticated RPC reports platform-admin status.

Do not expose `platform_admins` through the Data API, do not add a self-service admin RPC, and never place a Supabase secret or service-role key in the browser. Keep the number of platform administrators to the minimum needed.
