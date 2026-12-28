-- NOTA Phase 3: provider review, owner consent, attributed service history.
-- Additive only. Existing Phase 1/2 tables and identities remain intact.

create type public.provider_application_status as enum
  ('draft','pending_review','needs_info','approved','rejected');

create table public.provider_applications (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null unique references public.providers(id) on delete restrict,
  legal_name text not null check (char_length(btrim(legal_name)) between 1 and 160),
  description text not null check (char_length(btrim(description)) between 20 and 3000),
  service_categories text[] not null check (cardinality(service_categories) between 1 and 20),
  contact_email text not null check (char_length(contact_email) <= 254),
  contact_phone text check (contact_phone is null or char_length(contact_phone) <= 40),
  service_region text not null check (char_length(btrim(service_region)) between 2 and 160),
  status public.provider_application_status not null default 'draft',
  submitted_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  review_note text check (review_note is null or char_length(review_note) <= 1200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index provider_applications_status_idx on public.provider_applications(status, submitted_at desc);

create table public.provider_application_evidence (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.provider_applications(id) on delete restrict,
  object_path text not null unique check (object_path ~ '^[0-9a-f-]{36}/[^/].*$'),
  file_name text not null check (char_length(file_name) between 1 and 255),
  content_type text not null check (content_type in ('application/pdf','image/jpeg','image/png','image/webp')),
  size_bytes bigint not null check (size_bytes between 1 and 12582912),
  uploaded_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);

create table public.provider_status_history (
  id bigint generated always as identity primary key,
  provider_id uuid not null references public.providers(id) on delete restrict,
  old_status public.provider_status,
  new_status public.provider_status not null,
  changed_by uuid references auth.users(id) on delete set null,
  reason text check (reason is null or char_length(reason) <= 1200),
  created_at timestamptz not null default now()
);

create table public.provider_asset_authorizations (
  id uuid primary key default gen_random_uuid(),
  asset_id uuid not null references public.assets(id) on delete restrict,
  provider_id uuid not null references public.providers(id) on delete restrict,
  granted_by uuid not null references auth.users(id) on delete restrict,
  scopes text[] not null default array['service_record_create']::text[]
    check (scopes <@ array['service_record_create','service_record_public_summary']::text[]
      and 'service_record_create' = any(scopes) and cardinality(scopes) > 0),
  granted_at timestamptz not null default now(),
  expires_at timestamptz,
  revoked_at timestamptz,
  check (expires_at is null or expires_at > granted_at)
);
create index provider_asset_auth_active_idx
  on public.provider_asset_authorizations(provider_id, asset_id)
  where revoked_at is null;
create unique index provider_asset_one_active_grant_idx
  on public.provider_asset_authorizations(asset_id, provider_id)
  where revoked_at is null;

create table public.service_records (
  id uuid primary key default gen_random_uuid(),
  asset_id uuid not null references public.assets(id) on delete restrict,
  provider_id uuid not null references public.providers(id) on delete restrict,
  created_by uuid not null references auth.users(id) on delete restrict,
  provider_name_snapshot text not null,
  provider_verified_at_creation boolean not null default true,
  service_type text not null check (char_length(btrim(service_type)) between 2 and 100),
  service_date date not null,
  description text not null check (char_length(btrim(description)) between 10 and 3000),
  public_summary text check (public_summary is null or char_length(public_summary) <= 800),
  reference_code text check (reference_code is null or char_length(reference_code) <= 100),
  is_public boolean not null default false,
  created_at timestamptz not null default now()
);
create index service_records_asset_idx on public.service_records(asset_id, service_date desc);
create index service_records_provider_idx on public.service_records(provider_id, service_date desc);

create table public.service_record_amendments (
  id uuid primary key default gen_random_uuid(),
  service_record_id uuid not null references public.service_records(id) on delete restrict,
  created_by uuid not null references auth.users(id) on delete restrict,
  reason text not null check (char_length(btrim(reason)) between 5 and 1000),
  correction jsonb not null check (jsonb_typeof(correction) = 'object'),
  created_at timestamptz not null default now()
);
create index service_amendments_record_idx on public.service_record_amendments(service_record_id, created_at);

-- Every application, authorization, record, and amendment is retained as an audit trail.
create function private.phase3_append_only() returns trigger
language plpgsql set search_path = '' as $$
begin raise exception 'this history is append-only'; end $$;

create trigger provider_status_history_no_change before update or delete on public.provider_status_history
for each row execute function private.phase3_append_only();
create trigger service_records_no_change before update or delete on public.service_records
for each row execute function private.phase3_append_only();
create trigger service_amendments_no_change before update or delete on public.service_record_amendments
for each row execute function private.phase3_append_only();

create function private.provider_can_access_asset(p_asset_id uuid, p_provider_id uuid, p_scope text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.provider_asset_authorizations a
    where a.asset_id = p_asset_id and a.provider_id = p_provider_id
      and a.revoked_at is null and (a.expires_at is null or a.expires_at > now())
      and p_scope = any(a.scopes)
  )
$$;
revoke execute on function private.provider_can_access_asset(uuid,uuid,text) from public, anon;
revoke execute on function private.provider_can_access_asset(uuid,uuid,text) from authenticated;

-- All writes are RPC-only. The application cannot assign provider status or write service history directly.
revoke all on public.provider_applications, public.provider_application_evidence,
  public.provider_status_history, public.provider_asset_authorizations,
  public.service_records, public.service_record_amendments from anon, authenticated;
grant select on public.provider_applications, public.provider_application_evidence,
  public.provider_status_history, public.provider_asset_authorizations,
  public.service_records, public.service_record_amendments to authenticated;

alter table public.provider_applications enable row level security;
alter table public.provider_application_evidence enable row level security;
alter table public.provider_status_history enable row level security;
alter table public.provider_asset_authorizations enable row level security;
alter table public.service_records enable row level security;
alter table public.service_record_amendments enable row level security;

create policy provider_application_read on public.provider_applications for select to authenticated
using (exists (select 1 from public.providers p where p.id = provider_id and p.owner_user_id = auth.uid()) or private.is_admin());
create policy provider_evidence_read on public.provider_application_evidence for select to authenticated
using (exists (select 1 from public.provider_applications a join public.providers p on p.id = a.provider_id
  where a.id = application_id and p.owner_user_id = auth.uid()) or private.is_admin());
create policy provider_status_history_read on public.provider_status_history for select to authenticated
using (exists (select 1 from public.providers p where p.id = provider_id and p.owner_user_id = auth.uid()) or private.is_admin());
create policy provider_authorization_read on public.provider_asset_authorizations for select to authenticated
using (private.can_manage_asset(asset_id) or exists (select 1 from public.providers p where p.id = provider_id and p.owner_user_id = auth.uid()) or private.is_admin());
create policy service_record_read on public.service_records for select to authenticated
using (private.can_access_asset(asset_id) or exists (select 1 from public.providers p where p.id = provider_id and p.owner_user_id = auth.uid()) or private.is_admin());
create policy service_amendment_read on public.service_record_amendments for select to authenticated
using (exists (select 1 from public.service_records r where r.id = service_record_id and
  (private.can_access_asset(r.asset_id) or exists (select 1 from public.providers p where p.id = r.provider_id and p.owner_user_id = auth.uid()) or private.is_admin())));

-- The client may discover whether to show admin navigation, but cannot read or mutate the admin roster.
create function public.is_platform_admin()
returns boolean language sql stable set search_path = '' as $is_platform_admin$
  select auth.uid() is not null and private.is_admin()
$is_platform_admin$;
revoke all on function public.is_platform_admin() from public, anon;
grant execute on function public.is_platform_admin() to authenticated;

-- Application submission: a provider can submit only its own profile.
create function public.submit_provider_application(
  p_legal_name text, p_description text, p_service_categories text[],
  p_contact_email text, p_contact_phone text, p_service_region text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_provider public.providers%rowtype; v_id uuid;
begin
  if auth.uid() is null then raise exception 'authentication required' using errcode='42501'; end if;
  select * into v_provider from public.providers where owner_user_id=auth.uid() for update;
  if not found or v_provider.status in ('verified','suspended') then raise exception 'provider cannot apply' using errcode='42501'; end if;
  if p_legal_name is null or char_length(btrim(p_legal_name)) not between 1 and 160
    or p_description is null or char_length(btrim(p_description)) not between 20 and 3000
    or p_service_categories is null or cardinality(p_service_categories) not between 1 and 20
    or p_contact_email is null or char_length(p_contact_email)>254
    or p_service_region is null or char_length(btrim(p_service_region)) not between 2 and 160 then
    raise exception 'invalid application data' using errcode='22023';
  end if;
  insert into public.provider_applications(provider_id,legal_name,description,service_categories,contact_email,contact_phone,service_region,status,submitted_at)
  values (v_provider.id,btrim(p_legal_name),btrim(p_description),p_service_categories,btrim(p_contact_email),nullif(btrim(p_contact_phone),''),btrim(p_service_region),'pending_review',now())
  on conflict(provider_id) do update set legal_name=excluded.legal_name,description=excluded.description,
    service_categories=excluded.service_categories,contact_email=excluded.contact_email,contact_phone=excluded.contact_phone,
    service_region=excluded.service_region,status='pending_review',submitted_at=now(),reviewed_by=null,reviewed_at=null,review_note=null
  returning id into v_id;
  update public.providers set status='pending_review' where id=v_provider.id;
  insert into public.provider_status_history(provider_id,old_status,new_status,changed_by,reason)
  values(v_provider.id,v_provider.status,'pending_review',auth.uid(),'Application submitted');
  return v_id;
end $$;

create function public.review_provider_application(p_application_id uuid,p_decision text,p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_app public.provider_applications%rowtype; v_new public.provider_status; v_old public.provider_status;
begin
  if auth.uid() is null or not private.is_admin() then raise exception 'admin only' using errcode='42501'; end if;
  if p_decision is null or p_decision not in ('approved','rejected','needs_info') then raise exception 'invalid decision' using errcode='22023'; end if;
  select * into v_app from public.provider_applications where id=p_application_id for update;
  if not found then raise exception 'application not found'; end if;
  if v_app.status not in ('pending_review','needs_info') then raise exception 'application is not awaiting review' using errcode='22023'; end if;
  if exists(select 1 from public.providers p where p.id=v_app.provider_id and p.owner_user_id=auth.uid()) then
    raise exception 'cannot review your own provider application' using errcode='42501';
  end if;
  select status into v_old from public.providers where id=v_app.provider_id for update;
  v_new := case p_decision when 'approved' then 'verified'::public.provider_status when 'rejected' then 'rejected'::public.provider_status else 'pending_review'::public.provider_status end;
  update public.provider_applications set status=p_decision::public.provider_application_status,reviewed_by=auth.uid(),reviewed_at=now(),review_note=nullif(left(btrim(p_note),1200),'') where id=p_application_id;
  update public.providers set status=v_new where id=v_app.provider_id;
  insert into public.provider_status_history(provider_id,old_status,new_status,changed_by,reason)
  values(v_app.provider_id,v_old,v_new,auth.uid(),nullif(left(btrim(p_note),1200),''));
end $$;

create function public.grant_provider_asset_access(
  p_asset_id uuid,p_provider_id uuid,p_expires_at timestamptz default null,
  p_scopes text[] default array['service_record_create']::text[]
) returns uuid language plpgsql security definer set search_path = '' as $grant$
declare v_id uuid;
begin
  if auth.uid() is null or not private.can_manage_asset(p_asset_id) then raise exception 'asset owner authorization required' using errcode='42501'; end if;
  if not exists(select 1 from public.providers where id=p_provider_id and status='verified') then raise exception 'provider is not verified' using errcode='42501'; end if;
  if p_expires_at is not null and p_expires_at <= now() then raise exception 'expiry must be in the future' using errcode='22023'; end if;
  if exists(select 1 from public.provider_asset_authorizations a where a.asset_id=p_asset_id and a.provider_id=p_provider_id and a.revoked_at is null) then
    raise exception 'provider already has active access to this asset' using errcode='23505';
  end if;
  if p_scopes is null or not ('service_record_create' = any(p_scopes))
    or array_position(p_scopes,null) is not null or cardinality(p_scopes)>2
    or not (p_scopes <@ array['service_record_create','service_record_public_summary']::text[]) then
    raise exception 'invalid provider access scopes' using errcode='22023';
  end if;
  insert into public.provider_asset_authorizations(asset_id,provider_id,granted_by,expires_at,scopes)
  values(p_asset_id,p_provider_id,auth.uid(),p_expires_at,p_scopes) returning id into v_id;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details)
  values(auth.uid(),'provider_asset_access_granted','provider_asset_authorization',v_id,
    jsonb_build_object('asset_id',p_asset_id,'provider_id',p_provider_id,'expires_at',p_expires_at));
  return v_id;
end $grant$;

create function public.revoke_provider_asset_access(p_authorization_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_auth public.provider_asset_authorizations%rowtype;
begin
  if auth.uid() is null then raise exception 'authentication required' using errcode='42501'; end if;
  select * into v_auth from public.provider_asset_authorizations where id=p_authorization_id for update;
  if not found or v_auth.revoked_at is not null or not private.can_manage_asset(v_auth.asset_id) then
    raise exception 'authorization not found or not allowed' using errcode='42501';
  end if;
  update public.provider_asset_authorizations set revoked_at=now() where id=p_authorization_id;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details)
  values(auth.uid(),'provider_asset_access_revoked','provider_asset_authorization',p_authorization_id,
    jsonb_build_object('asset_id',v_auth.asset_id,'provider_id',v_auth.provider_id));
end $$;

create function public.create_provider_service_record(
  p_asset_id uuid,p_service_type text,p_service_date date,p_description text,
  p_public_summary text default null,p_reference_code text default null,p_is_public boolean default false
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_provider public.providers%rowtype; v_id uuid;
begin
  if auth.uid() is null then raise exception 'authentication required' using errcode='42501'; end if;
  select * into v_provider from public.providers where owner_user_id=auth.uid() and status='verified';
  if not found or not private.provider_can_access_asset(p_asset_id,v_provider.id,'service_record_create') then
    raise exception 'verified provider consent required' using errcode='42501';
  end if;
  if coalesce(p_is_public,false) and (
    p_public_summary is null or char_length(btrim(p_public_summary)) = 0
    or not private.provider_can_access_asset(p_asset_id,v_provider.id,'service_record_public_summary')
  ) then raise exception 'owner consent for public summary required' using errcode='42501'; end if;
  if not exists(select 1 from public.assets where id=p_asset_id and status='active') then raise exception 'asset unavailable'; end if;
  if p_service_type is null or char_length(btrim(p_service_type)) not between 2 and 100
    or p_service_date is null or p_service_date > current_date
    or p_description is null or char_length(btrim(p_description)) not between 10 and 3000
    or (p_public_summary is not null and char_length(p_public_summary)>800) then
    raise exception 'invalid service record' using errcode='22023';
  end if;
  insert into public.service_records(asset_id,provider_id,created_by,provider_name_snapshot,provider_verified_at_creation,service_type,service_date,description,public_summary,reference_code,is_public)
  values(p_asset_id,v_provider.id,auth.uid(),v_provider.display_name,true,btrim(p_service_type),p_service_date,btrim(p_description),nullif(btrim(p_public_summary),''),nullif(btrim(p_reference_code),''),coalesce(p_is_public,false))
  returning id into v_id;
  insert into public.asset_events(asset_id,actor_id,event_type,source_type,details)
  values(p_asset_id,auth.uid(),'provider_service_record','provider',jsonb_build_object('service_record_id',v_id));
  return v_id;
end $$;

create function public.amend_provider_service_record(p_service_record_id uuid,p_reason text,p_correction jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_record public.service_records%rowtype; v_id uuid;
begin
  if auth.uid() is null then raise exception 'authentication required' using errcode='42501'; end if;
  select r.* into v_record from public.service_records r join public.providers p on p.id=r.provider_id
  where r.id=p_service_record_id and p.owner_user_id=auth.uid() for update;
  if not found then raise exception 'record not found' using errcode='42501'; end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 5 and 1000
    or p_correction is null or jsonb_typeof(p_correction)<>'object'
    or p_correction = '{}'::jsonb
    or (p_correction - array['description','public_summary']) <> '{}'::jsonb
    or (p_correction ? 'description' and (
      jsonb_typeof(p_correction->'description') <> 'string'
      or char_length(btrim(p_correction->>'description')) not between 10 and 3000
    ))
    or (p_correction ? 'public_summary' and p_correction->'public_summary' <> 'null'::jsonb and (
      jsonb_typeof(p_correction->'public_summary') <> 'string'
      or char_length(p_correction->>'public_summary') > 800
    )) then
    raise exception 'invalid amendment' using errcode='22023';
  end if;
  insert into public.service_record_amendments(service_record_id,created_by,reason,correction)
  values(p_service_record_id,auth.uid(),btrim(p_reason),p_correction) returning id into v_id;
  insert into public.asset_events(asset_id,actor_id,event_type,source_type,details)
  values(v_record.asset_id,auth.uid(),'provider_service_amended','provider',jsonb_build_object('service_record_id',p_service_record_id,'amendment_id',v_id));
  return v_id;
end $$;

-- Extend the existing asset event allow-list without changing prior event rows.
alter table public.asset_events drop constraint asset_events_event_type_check;
alter table public.asset_events add constraint asset_events_event_type_check
  check (event_type in ('asset_registered','asset_updated','asset_archived','qr_rotated','provider_service_record','provider_service_amended'));

-- Extend the public passport only with deliberately public service summaries and source attribution.
create or replace function public.get_public_asset_passport(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if p_token is null or length(p_token)<32 or length(p_token)>128 then return null; end if;
  select jsonb_build_object(
    'nota_id',a.nota_id,'name',a.name,
    'category',jsonb_build_object('key',c.key,'name_en',c.name_en,'name_ar',c.name_ar),
    'brand',a.brand,'model',a.model,'description',a.description,
    'registered_at',a.created_at,'status',a.status,
    'ownership_status',case when exists(select 1 from public.asset_owners ao where ao.asset_id=a.id and ao.ended_at is null) then 'current' else 'unavailable' end,
    'images',coalesce((select jsonb_agg(jsonb_build_object('bucket',att.bucket_id,'path',att.object_path) order by att.created_at)
      from public.asset_attachments att where att.asset_id=a.id and att.bucket_id='nota-public-asset-images' and att.is_public),'[]'::jsonb),
    'timeline',jsonb_build_array(jsonb_build_object('type','asset_registered','at',a.created_at)),
    'service_history',coalesce((select jsonb_agg(jsonb_build_object(
      'service_type',r.service_type,'service_date',r.service_date,'provider_name',r.provider_name_snapshot,
      'provider_verified',r.provider_verified_at_creation,'summary',r.public_summary,'recorded_at',r.created_at
    ) order by r.service_date desc,r.created_at desc)
      from public.service_records r where r.asset_id=a.id and r.is_public and r.public_summary is not null),'[]'::jsonb)
  ) into result
  from public.asset_qr_tokens q join public.assets a on a.id=q.asset_id
  join public.asset_categories c on c.id=a.category_id
  where q.token_hash=extensions.digest(convert_to(p_token,'UTF8'),'sha256')
    and q.revoked_at is null and a.is_public and a.status='active';
  return result;
end $$;


create function public.list_my_authorized_assets()
returns table(authorization_id uuid,asset_id uuid,nota_id text,asset_name text,expires_at timestamptz,scopes text[])
language sql stable security definer set search_path = '' as $$
  select a.id, a.asset_id, x.nota_id, x.name, a.expires_at, a.scopes
  from public.provider_asset_authorizations a
  join public.providers p on p.id=a.provider_id
  join public.assets x on x.id=a.asset_id
  where p.owner_user_id=auth.uid() and p.status='verified'
    and a.revoked_at is null and (a.expires_at is null or a.expires_at>now())
    and x.status='active'
  order by a.granted_at desc
$$;

-- RPC access: explicit authenticated-only execution; no client direct writes.

create function public.add_provider_application_evidence(
  p_object_path text,p_file_name text,p_content_type text,p_size_bytes bigint
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_provider_id uuid; v_application_id uuid; v_id uuid;
begin
  if auth.uid() is null then raise exception 'authentication required' using errcode='42501'; end if;
  if p_object_path is null or split_part(p_object_path,'/',1)<>auth.uid()::text
    or not exists (select 1 from storage.objects o where o.bucket_id='nota-provider-evidence' and o.name=p_object_path)
    or p_file_name is null or char_length(p_file_name) not between 1 and 255
    or p_content_type not in ('application/pdf','image/jpeg','image/png','image/webp')
    or p_size_bytes not between 1 and 12582912 then raise exception 'invalid evidence metadata' using errcode='22023'; end if;
  select id into v_provider_id from public.providers where owner_user_id=auth.uid();
  select id into v_application_id from public.provider_applications where provider_id=v_provider_id and status in ('draft','pending_review','needs_info');
  if v_application_id is null then raise exception 'submit a provider application first' using errcode='42501'; end if;
  insert into public.provider_application_evidence(application_id,object_path,file_name,content_type,size_bytes,uploaded_by)
  values(v_application_id,p_object_path,p_file_name,p_content_type,p_size_bytes,auth.uid()) returning id into v_id;
  return v_id;
end $$;

create or replace function public.list_verified_providers()
returns table(provider_id uuid,display_name text,kind public.provider_kind)
language sql stable security definer set search_path = '' as $$
  select p.id,p.display_name,p.kind
  from public.providers p
  where auth.uid() is not null and p.status='verified'
  order by p.display_name
  limit 100
$$;

revoke all on function public.submit_provider_application(text,text,text[],text,text,text),
  public.review_provider_application(uuid,text,text),
  public.grant_provider_asset_access(uuid,uuid,timestamptz,text[]),
  public.revoke_provider_asset_access(uuid),
  public.create_provider_service_record(uuid,text,date,text,text,text,boolean),
  public.amend_provider_service_record(uuid,text,jsonb),
  public.add_provider_application_evidence(text,text,text,bigint), public.list_verified_providers(), public.list_my_authorized_assets() from public, anon;
grant execute on function public.submit_provider_application(text,text,text[],text,text,text),
  public.review_provider_application(uuid,text,text),
  public.grant_provider_asset_access(uuid,uuid,timestamptz,text[]),
  public.revoke_provider_asset_access(uuid),
  public.create_provider_service_record(uuid,text,date,text,text,text,boolean),
  public.amend_provider_service_record(uuid,text,jsonb),
  public.add_provider_application_evidence(text,text,text,bigint), public.list_verified_providers(), public.list_my_authorized_assets() to authenticated;

revoke all on function public.get_public_asset_passport(text) from public;
grant execute on function public.get_public_asset_passport(text) to anon, authenticated;

-- Keep application evidence private; deployment must create this private bucket before uploads.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('nota-provider-evidence','nota-provider-evidence',false,12582912,array['application/pdf','image/jpeg','image/png','image/webp'])
on conflict(id) do nothing;

create policy provider_evidence_storage_read on storage.objects for select to authenticated
using (bucket_id='nota-provider-evidence' and (
  private.is_admin() or exists (
    select 1 from public.provider_application_evidence e
    join public.provider_applications a on a.id=e.application_id
    join public.providers p on p.id=a.provider_id
    where e.object_path=objects.name and p.owner_user_id=auth.uid()
  )
));
create policy provider_evidence_storage_insert on storage.objects for insert to authenticated
with check (bucket_id='nota-provider-evidence' and (storage.foldername(objects.name))[1] = auth.uid()::text);
