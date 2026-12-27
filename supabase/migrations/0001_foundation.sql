-- NOTA Phase 1: identity of people, organizations and providers.
create schema if not exists private;
revoke all on schema private from public;

create type public.account_type    as enum ('individual','business','provider');
create type public.org_role        as enum ('owner','admin','member');
create type public.provider_status as enum ('unverified','pending_review','verified','suspended','rejected');
create type public.provider_kind   as enum ('technician','workshop','maintenance_company','authorized_service');

create table public.profiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 80),
  account_type public.account_type not null default 'individual',
  locale       text not null default 'en' check (locale in ('en','ar')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table public.organizations (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(btrim(name)) between 1 and 120),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.organization_members (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id         uuid not null references auth.users(id) on delete cascade,
  role            public.org_role not null default 'member',
  created_at      timestamptz not null default now(),
  primary key (organization_id, user_id)
);
create index organization_members_user_idx on public.organization_members(user_id);

create table public.providers (
  id            uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null unique references auth.users(id) on delete cascade,
  display_name  text not null check (char_length(btrim(display_name)) between 1 and 120),
  kind          public.provider_kind not null default 'technician',
  status        public.provider_status not null default 'unverified',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table public.platform_admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.audit_logs (
  id          bigint generated always as identity primary key,
  actor_id    uuid,               -- no foreign key: history outlives accounts
  action      text not null,
  entity_type text not null,
  entity_id   uuid,
  details     jsonb not null default '{}',
  created_at  timestamptz not null default now()
);
create index audit_logs_entity_idx on public.audit_logs(entity_type, entity_id, created_at);

-- Helpers used by policies. SECURITY DEFINER avoids recursive RLS.
create function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.platform_admins where user_id = auth.uid())
$$;

create function private.is_org_member(org uuid, roles public.org_role[] default null) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.organization_members
                 where organization_id = org and user_id = auth.uid()
                   and (roles is null or role = any(roles)))
$$;

create function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

create trigger profiles_touch      before update on public.profiles      for each row execute function private.touch_updated_at();
create trigger organizations_touch before update on public.organizations for each row execute function private.touch_updated_at();
create trigger providers_touch     before update on public.providers     for each row execute function private.touch_updated_at();

create function private.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  old_row jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  new_row jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  row_data jsonb := coalesce(new_row, old_row);
begin
  -- Store which fields changed, not their values, to keep personal data out of the log.
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
  values (auth.uid(), lower(tg_op), tg_table_name,
          coalesce(row_data->>'id', row_data->>'organization_id', row_data->>'user_id')::uuid,
          jsonb_build_object(
            'changed', coalesce((select jsonb_agg(n.key) from jsonb_each(new_row) n
                                 where old_row is not null and n.value is distinct from old_row->n.key), '[]'),
            'status', row_data->>'status', 'role', row_data->>'role'));
  return coalesce(new, old);
end $$;

create trigger profiles_audit        after insert or update or delete on public.profiles             for each row execute function private.audit_row();
create trigger organizations_audit   after insert or update or delete on public.organizations        for each row execute function private.audit_row();
create trigger members_audit         after insert or update or delete on public.organization_members for each row execute function private.audit_row();
create trigger providers_audit       after insert or update or delete on public.providers            for each row execute function private.audit_row();
create trigger platform_admins_audit after insert or update or delete on public.platform_admins      for each row execute function private.audit_row();

create function private.audit_is_append_only() returns trigger
language plpgsql set search_path = '' as $$
begin raise exception 'audit_logs is append-only'; end $$;
create trigger audit_no_change   before update or delete on public.audit_logs for each row execute function private.audit_is_append_only();
create trigger audit_no_truncate before truncate on public.audit_logs for each statement execute function private.audit_is_append_only();

-- Account creation. Sign-up metadata is user-controlled: treat every value as hostile.
create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  meta  jsonb := coalesce(new.raw_user_meta_data, '{}');
  kind  public.account_type;
  pkind public.provider_kind;
  who   text;
  org   uuid;
begin
  kind := case meta->>'account_type' when 'business' then 'business'
                                     when 'provider' then 'provider'
                                     else 'individual' end;
  who := coalesce(nullif(btrim(left(btrim(meta->>'display_name'), 80)), ''),
                  nullif(left(split_part(new.email, '@', 1), 80), ''), 'Member');

  insert into public.profiles(id, display_name, account_type, locale)
  values (new.id, who, kind, case when meta->>'locale' = 'ar' then 'ar' else 'en' end);

  if kind = 'business' then
    insert into public.organizations(name, created_by)
    values (coalesce(nullif(btrim(left(btrim(meta->>'organization_name'), 120)), ''), who), new.id)
    returning id into org;
    insert into public.organization_members(organization_id, user_id, role) values (org, new.id, 'owner');
  elsif kind = 'provider' then
    pkind := case when meta->>'provider_kind' in ('technician','workshop','maintenance_company','authorized_service')
                  then (meta->>'provider_kind')::public.provider_kind else 'technician' end;
    insert into public.providers(owner_user_id, display_name, kind) values (new.id, who, pkind);
  end if;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function private.handle_new_user();

-- Privileges: remove Supabase's broad defaults, then grant the minimum.
revoke all on public.profiles, public.organizations, public.organization_members,
              public.providers, public.platform_admins, public.audit_logs from anon, authenticated;
grant select on public.profiles, public.organizations, public.organization_members,
                public.providers, public.audit_logs to authenticated;
grant update (display_name, locale) on public.profiles      to authenticated;
grant update (name)                 on public.organizations to authenticated;
grant update (display_name, kind)   on public.providers     to authenticated;

revoke execute on all functions in schema private from public;
grant usage on schema private to authenticated;
grant execute on function private.is_admin(), private.is_org_member(uuid, public.org_role[]) to authenticated;

alter table public.profiles             enable row level security;
alter table public.organizations        enable row level security;
alter table public.organization_members enable row level security;
alter table public.providers            enable row level security;
alter table public.platform_admins      enable row level security;
alter table public.audit_logs           enable row level security;

create policy profiles_read   on public.profiles for select to authenticated using (id = auth.uid() or private.is_admin());
create policy profiles_update on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy organizations_read   on public.organizations for select to authenticated
  using (private.is_org_member(id) or private.is_admin());
create policy organizations_update on public.organizations for update to authenticated
  using (private.is_org_member(id, array['owner','admin']::public.org_role[]))
  with check (private.is_org_member(id, array['owner','admin']::public.org_role[]));

create policy members_read on public.organization_members for select to authenticated
  using (private.is_org_member(organization_id) or private.is_admin());

create policy providers_read on public.providers for select to authenticated
  using (owner_user_id = auth.uid() or private.is_admin());
-- A reviewed provider must not be able to rename itself into someone else.
create policy providers_update on public.providers for update to authenticated
  using (owner_user_id = auth.uid() and status in ('unverified','rejected'))
  with check (owner_user_id = auth.uid());

create policy audit_read on public.audit_logs for select to authenticated using (private.is_admin());
