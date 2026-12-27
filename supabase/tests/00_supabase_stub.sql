-- Minimal imitation of what Supabase provides, for local tests only. Never run on Supabase.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create schema extensions;
create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth, public to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
-- Supabase grants everything on new public tables by default; reproduce that so revokes are really tested.
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;

create schema storage;
grant usage on schema storage to anon, authenticated, service_role;
create table storage.buckets (
  id text primary key, name text not null, public boolean not null default false,
  file_size_limit bigint, allowed_mime_types text[]
);
create table storage.objects (
  id uuid primary key default gen_random_uuid(), bucket_id text not null references storage.buckets(id),
  name text not null, owner uuid, metadata jsonb not null default '{}'::jsonb,
  unique(bucket_id, name)
);
alter table storage.objects enable row level security;
grant select, insert on storage.objects to anon, authenticated, service_role;
create function storage.foldername(object_name text) returns text[] language sql immutable as $$
  select case when array_length(string_to_array(object_name, '/'), 1) > 1
    then (string_to_array(object_name, '/'))[1:array_length(string_to_array(object_name, '/'), 1) - 1]
    else array[]::text[] end
$$;
grant execute on function storage.foldername(text) to anon, authenticated, service_role;
