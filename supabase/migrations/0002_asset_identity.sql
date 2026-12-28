-- NOTA Phase 2: universal asset identity, private ownership, QR tokens and public passport.
-- Apply after 0001_foundation.sql in a Supabase project.

create extension if not exists pgcrypto with schema extensions;

create type public.asset_status as enum ('active', 'archived');

create table public.asset_categories (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[a-z][a-z0-9_]{1,39}$'),
  name_en text not null,
  name_ar text not null,
  sort_order integer not null default 100,
  created_at timestamptz not null default now()
);

insert into public.asset_categories(key, name_en, name_ar, sort_order) values
  ('vehicles', 'Vehicles', 'المركبات', 10),
  ('electronics', 'Electronics', 'الإلكترونيات', 20),
  ('appliances', 'Home appliances', 'الأجهزة المنزلية', 30),
  ('furniture', 'Furniture', 'الأثاث', 40),
  ('industrial_equipment', 'Industrial equipment', 'المعدات الصناعية', 50),
  ('machinery', 'Machinery', 'الآلات', 60),
  ('other', 'Other assets', 'أصول أخرى', 100)
on conflict (key) do nothing;

create table public.assets (
  id uuid primary key default gen_random_uuid(),
  nota_id text not null unique default ('NT-' || upper(substr(encode(extensions.gen_random_bytes(16), 'hex'), 1, 32))),
  category_id uuid not null references public.asset_categories(id) on delete restrict,
  created_by uuid not null references auth.users(id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  brand text check (brand is null or char_length(brand) <= 100),
  model text check (model is null or char_length(model) <= 100),
  serial_number text check (serial_number is null or char_length(serial_number) <= 120),
  purchase_date date,
  description text check (description is null or char_length(description) <= 2000),
  is_public boolean not null default false,
  status public.asset_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index assets_category_idx on public.assets(category_id, created_at desc);
create index assets_creator_idx on public.assets(created_by, created_at desc);

-- An asset has exactly one active owner. The owner can be a person or an organisation.
-- Ownership history remains separate from the asset's permanent identity.
create table public.asset_owners (
  id uuid primary key default gen_random_uuid(),
  asset_id uuid not null references public.assets(id) on delete restrict,
  owner_user_id uuid references auth.users(id) on delete restrict,
  organization_id uuid references public.organizations(id) on delete restrict,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  check ((owner_user_id is not null) <> (organization_id is not null)),
  check (ended_at is null or ended_at >= started_at)
);
create unique index asset_one_current_owner on public.asset_owners(asset_id) where ended_at is null;
create index asset_owners_user_idx on public.asset_owners(owner_user_id, asset_id) where ended_at is null;
create index asset_owners_org_idx on public.asset_owners(organization_id, asset_id) where ended_at is null;

-- Only a SHA-256 digest is stored. The raw, opaque token is returned once to the owner.
create table public.asset_qr_tokens (
  token_hash bytea primary key,
  asset_id uuid not null references public.assets(id) on delete restrict,
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);
create unique index asset_one_active_qr on public.asset_qr_tokens(asset_id) where revoked_at is null;

-- Public photos and private documents use separate Storage buckets.
create table public.asset_attachments (
  id uuid primary key default gen_random_uuid(),
  asset_id uuid not null references public.assets(id) on delete restrict,
  bucket_id text not null check (bucket_id in ('nota-public-asset-images', 'nota-private-asset-files')),
  object_path text not null,
  file_name text not null check (char_length(file_name) between 1 and 255),
  content_type text not null,
  size_bytes bigint not null check (size_bytes between 1 and 12582912),
  kind text not null check (kind in ('image', 'document')),
  is_public boolean not null default false,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique(bucket_id, object_path),
  check (object_path ~ '^NT-[0-9A-F]{32}/[^/].*$'),
  check (
    (bucket_id = 'nota-public-asset-images' and kind = 'image' and is_public)
    or (bucket_id = 'nota-private-asset-files' and not is_public)
  )
);
create index asset_attachments_asset_idx on public.asset_attachments(asset_id, created_at);

create table public.asset_events (
  id bigint generated always as identity primary key,
  asset_id uuid not null references public.assets(id) on delete restrict,
  actor_id uuid,
  event_type text not null check (event_type in ('asset_registered','asset_updated','asset_archived','qr_rotated')),
  source_type text not null check (source_type in ('owner','provider','system','admin')),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index asset_events_asset_idx on public.asset_events(asset_id, created_at desc);

create function private.can_access_asset(p_asset_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.asset_owners ao
    where ao.asset_id = p_asset_id and ao.ended_at is null
      and (ao.owner_user_id = auth.uid() or private.is_org_member(ao.organization_id))
  )
$$;

create function private.can_manage_asset(p_asset_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.asset_owners ao
    where ao.asset_id = p_asset_id and ao.ended_at is null
      and (ao.owner_user_id = auth.uid()
        or private.is_org_member(ao.organization_id, array['owner','admin']::public.org_role[]))
  )
$$;

revoke execute on function private.can_access_asset(uuid), private.can_manage_asset(uuid) from public;
grant execute on function private.can_access_asset(uuid), private.can_manage_asset(uuid) to authenticated;

-- Identity and publication are fixed at registration. Public object URLs may be cached
-- outside NOTA, so privacy cannot be silently reversed after opting into publication.
create function private.guard_asset_identity() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.id is distinct from old.id
    or new.nota_id is distinct from old.nota_id
    or new.category_id is distinct from old.category_id
    or new.created_by is distinct from old.created_by
    or new.created_at is distinct from old.created_at
    or new.is_public is distinct from old.is_public then
    raise exception 'asset identity and publication choice are immutable';
  end if;
  return new;
end $$;
create trigger assets_guard_identity before update on public.assets
for each row execute function private.guard_asset_identity();

create function private.touch_asset_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;
create trigger assets_touch_updated_at before update on public.assets
for each row execute function private.touch_asset_updated_at();

-- The event stream is generated by trusted database triggers/functions, not client writes.
create function private.record_asset_event() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  changed_fields jsonb;
  actor uuid;
  event_name text;
begin
  actor := coalesce(auth.uid(), new.created_by);
  if tg_op = 'INSERT' then
    insert into public.asset_events(asset_id, actor_id, event_type, source_type, details)
    values (new.id, actor, 'asset_registered', 'owner', jsonb_build_object('nota_id', new.nota_id));
    return new;
  end if;

  select coalesce(jsonb_agg(n.key order by n.key), '[]'::jsonb) into changed_fields
  from jsonb_each(to_jsonb(new)) n
  where n.key not in ('updated_at') and n.value is distinct from (to_jsonb(old) -> n.key);

  if new.status = 'archived' and old.status <> 'archived' then
    event_name := 'asset_archived';
  else
    event_name := 'asset_updated';
  end if;
  if jsonb_array_length(changed_fields) > 0 then
    insert into public.asset_events(asset_id, actor_id, event_type, source_type, details)
    values (new.id, actor, event_name, 'owner', jsonb_build_object('changed_fields', changed_fields));
  end if;
  return new;
end $$;
create trigger assets_event_insert after insert on public.assets
for each row execute function private.record_asset_event();
create trigger assets_event_update after update on public.assets
for each row execute function private.record_asset_event();

create function private.asset_events_append_only() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'asset_events is append-only';
end $$;
create trigger asset_events_no_change before update or delete on public.asset_events
for each row execute function private.asset_events_append_only();
create trigger asset_events_no_truncate before truncate on public.asset_events
for each statement execute function private.asset_events_append_only();

-- Atomically creates the permanent identity, current ownership, audit event and first QR token.
create function public.register_asset(
  p_category_key text,
  p_name text,
  p_brand text default null,
  p_model text default null,
  p_serial_number text default null,
  p_purchase_date date default null,
  p_description text default null,
  p_is_public boolean default false,
  p_organization_id uuid default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_category uuid;
  v_asset public.assets%rowtype;
  v_token text;
begin
  if v_user is null then raise exception 'authentication required' using errcode = '42501'; end if;
  if p_name is null or char_length(btrim(p_name)) not between 1 and 120 then
    raise exception 'invalid asset name' using errcode = '22023';
  end if;
  select id into v_category from public.asset_categories where key = p_category_key;
  if v_category is null then raise exception 'invalid asset category' using errcode = '22023'; end if;
  if p_organization_id is not null and not private.is_org_member(p_organization_id, array['owner','admin']::public.org_role[]) then
    raise exception 'not allowed to register assets for this organisation' using errcode = '42501';
  end if;

  insert into public.assets(category_id, created_by, name, brand, model, serial_number, purchase_date, description, is_public)
  values (v_category, v_user, btrim(p_name), nullif(btrim(p_brand), ''), nullif(btrim(p_model), ''),
          nullif(btrim(p_serial_number), ''), p_purchase_date, nullif(btrim(p_description), ''), coalesce(p_is_public, false))
  returning * into v_asset;

  insert into public.asset_owners(asset_id, owner_user_id, organization_id)
  values (v_asset.id, case when p_organization_id is null then v_user else null end, p_organization_id);

  v_token := rtrim(translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/', '-_'), '=');
  insert into public.asset_qr_tokens(token_hash, asset_id)
  values (extensions.digest(convert_to(v_token, 'UTF8'), 'sha256'), v_asset.id);

  return jsonb_build_object('asset_id', v_asset.id, 'nota_id', v_asset.nota_id, 'qr_token', v_token);
end $$;

-- Rotates the public QR secret. The existing printed QR is invalidated immediately.
create function public.rotate_asset_qr(p_asset_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_token text;
begin
  if auth.uid() is null or not private.can_manage_asset(p_asset_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.asset_qr_tokens set revoked_at = now()
  where asset_id = p_asset_id and revoked_at is null;
  v_token := rtrim(translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/', '-_'), '=');
  insert into public.asset_qr_tokens(token_hash, asset_id)
  values (extensions.digest(convert_to(v_token, 'UTF8'), 'sha256'), p_asset_id);
  insert into public.asset_events(asset_id, actor_id, event_type, source_type, details)
  values (p_asset_id, auth.uid(), 'qr_rotated', 'owner', '{}'::jsonb);
  return v_token;
end $$;

create function public.get_public_asset_passport(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  result jsonb;
begin
  if p_token is null or length(p_token) < 32 or length(p_token) > 128 then return null; end if;
  select jsonb_build_object(
    'nota_id', a.nota_id,
    'name', a.name,
    'category', jsonb_build_object('key', c.key, 'name_en', c.name_en, 'name_ar', c.name_ar),
    'brand', a.brand,
    'model', a.model,
    'description', a.description,
    'registered_at', a.created_at,
    'status', a.status,
    'ownership_status', case when exists (select 1 from public.asset_owners ao where ao.asset_id = a.id and ao.ended_at is null) then 'current' else 'unavailable' end,
    'images', coalesce((
      select jsonb_agg(jsonb_build_object('bucket', att.bucket_id, 'path', att.object_path) order by att.created_at)
      from public.asset_attachments att
      where att.asset_id = a.id and att.bucket_id = 'nota-public-asset-images' and att.is_public
    ), '[]'::jsonb),
    'timeline', jsonb_build_array(jsonb_build_object('type', 'asset_registered', 'at', a.created_at))
  ) into result
  from public.asset_qr_tokens q
  join public.assets a on a.id = q.asset_id
  join public.asset_categories c on c.id = a.category_id
  where q.token_hash = extensions.digest(convert_to(p_token, 'UTF8'), 'sha256')
    and q.revoked_at is null and a.is_public and a.status = 'active';
  return result;
end $$;

-- A private QR can open its full page only for an authenticated current owner/org member.
-- Anonymous visitors cannot use this resolver to discover internal asset UUIDs.
create function public.get_accessible_asset_by_qr(p_token text) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  v_asset_id uuid;
begin
  if auth.uid() is null or p_token is null or length(p_token) < 32 or length(p_token) > 128 then
    return null;
  end if;
  select a.id into v_asset_id
  from public.asset_qr_tokens q
  join public.assets a on a.id = q.asset_id
  where q.token_hash = extensions.digest(convert_to(p_token, 'UTF8'), 'sha256')
    and q.revoked_at is null and private.can_access_asset(a.id)
  limit 1;
  return v_asset_id;
end $$;

create function public.archive_asset(p_asset_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not private.can_manage_asset(p_asset_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.assets set status = 'archived' where id = p_asset_id and status = 'active';
end $$;

revoke execute on function public.register_asset(text,text,text,text,text,date,text,boolean,uuid),
  public.rotate_asset_qr(uuid), public.archive_asset(uuid) from public, anon;
grant execute on function public.register_asset(text,text,text,text,text,date,text,boolean,uuid),
  public.rotate_asset_qr(uuid), public.archive_asset(uuid) to authenticated;
revoke execute on function public.get_public_asset_passport(text), public.get_accessible_asset_by_qr(text) from public;
revoke execute on function public.get_accessible_asset_by_qr(text) from anon;
grant execute on function public.get_public_asset_passport(text) to anon, authenticated;
grant execute on function public.get_accessible_asset_by_qr(text) to authenticated;

-- Tables are never directly readable by anonymous visitors. The passport RPC is the allow-list boundary.
revoke all on public.asset_categories, public.assets, public.asset_owners, public.asset_qr_tokens,
  public.asset_attachments, public.asset_events from anon, authenticated;
grant select on public.asset_categories to anon, authenticated;
grant select on public.assets, public.asset_owners, public.asset_attachments, public.asset_events to authenticated;
grant update (name, brand, model, serial_number, purchase_date, description)
  on public.assets to authenticated;
grant insert (asset_id, bucket_id, object_path, file_name, content_type, size_bytes, kind, is_public, created_by)
  on public.asset_attachments to authenticated;

alter table public.asset_categories enable row level security;
alter table public.assets enable row level security;
alter table public.asset_owners enable row level security;
alter table public.asset_qr_tokens enable row level security;
alter table public.asset_attachments enable row level security;
alter table public.asset_events enable row level security;

create policy asset_categories_public_read on public.asset_categories for select to anon, authenticated using (true);
create policy assets_owner_read on public.assets for select to authenticated using (private.can_access_asset(id));
create policy assets_owner_update on public.assets for update to authenticated
  using (private.can_manage_asset(id)) with check (private.can_manage_asset(id));
create policy asset_owners_owner_read on public.asset_owners for select to authenticated using (private.can_access_asset(asset_id));
create policy asset_attachments_owner_read on public.asset_attachments for select to authenticated using (private.can_access_asset(asset_id));
create policy asset_attachments_owner_insert on public.asset_attachments for insert to authenticated
  with check (
    created_by = auth.uid()
    and private.can_manage_asset(asset_id)
    and exists (select 1 from public.assets a where a.id = asset_id and object_path ~ ('^' || a.nota_id || '/[^/].*$'))
    and (
      (bucket_id = 'nota-public-asset-images' and kind = 'image' and is_public
        and exists (select 1 from public.assets a where a.id = asset_id and a.is_public))
      or (bucket_id = 'nota-private-asset-files' and not is_public)
    )
  );
create policy asset_events_owner_read on public.asset_events for select to authenticated using (private.can_access_asset(asset_id));

-- Buckets are separate by design: sensitive documents are never placed in a public bucket.
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values
  ('nota-public-asset-images', 'nota-public-asset-images', true, 8388608, array['image/jpeg','image/png','image/webp']),
  ('nota-private-asset-files', 'nota-private-asset-files', false, 12582912, array['application/pdf','image/jpeg','image/png','image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy nota_asset_storage_insert on storage.objects for insert to authenticated
with check (
  bucket_id in ('nota-public-asset-images','nota-private-asset-files')
  and (storage.foldername(objects.name))[1] ~* '^NT-[0-9A-F]{32}$'
  and exists (
    select 1 from public.assets a
    where a.nota_id = (storage.foldername(objects.name))[1]
      and private.can_manage_asset(a.id)
      and (bucket_id <> 'nota-public-asset-images' or a.is_public)
  )
);
create policy nota_asset_private_storage_read on storage.objects for select to authenticated
using (
  bucket_id = 'nota-private-asset-files'
  and (storage.foldername(objects.name))[1] ~* '^NT-[0-9A-F]{32}$'
  and exists (select 1 from public.assets a where a.nota_id = (storage.foldername(objects.name))[1] and private.can_access_asset(a.id))
);
-- Storage objects are immutable from the client; the app uploads new versions under new paths.

comment on table public.assets is 'Permanent asset identity; ownership is stored separately in asset_owners.';
comment on table public.asset_qr_tokens is 'Only SHA-256 token digests are stored; raw QR secrets are returned once.';
comment on function public.get_public_asset_passport(text) is 'Anonymous allow-list endpoint. Never returns owner identity, serial number, or private attachments.';
