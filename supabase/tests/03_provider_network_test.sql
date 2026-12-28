-- Phase 3 integration and privilege regression checks on a throwaway PostgreSQL cluster.
\set ON_ERROR_STOP on
\set QUIET on

create function public.rejected(stmt text, expected_state text, label text) returns void language plpgsql as $test$
begin
  begin
    execute stmt;
  exception when others then
    if sqlstate = expected_state then
      raise notice 'pass: %', label;
      return;
    end if;
    raise;
  end;
  raise exception 'FAIL: % (statement was allowed)', label;
end
$test$;

-- Create one provider applicant and one platform administrator for this isolated test.
insert into auth.users(id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-00000000001a','phase3-provider@example.test','{"display_name":"Phase 3 Workshop","account_type":"provider","provider_kind":"workshop"}'),
 ('00000000-0000-0000-0000-00000000001b','phase3-admin@example.test','{"display_name":"Phase 3 Admin","account_type":"individual"}');
insert into public.platform_admins(user_id) values ('00000000-0000-0000-0000-00000000001b');

select id as test_provider_id from public.providers where owner_user_id='00000000-0000-0000-0000-00000000001a' \gset
select '00000000-0000-0000-0000-00000000001a' as provider_user_id \gset
select '00000000-0000-0000-0000-00000000000e' as asset_owner_id \gset

-- The asset owner creates a public test asset before provider approval.
set role authenticated;
set request.jwt.claim.sub = :'asset_owner_id';
select public.register_asset('vehicles','Phase 3 Consent Test',p_brand=>'NOTA',p_is_public=>true) as test_asset \gset
select (:'test_asset'::jsonb ->> 'asset_id') as test_asset_id \gset
select (:'test_asset'::jsonb ->> 'qr_token') as test_asset_token \gset
reset role;

-- Applicant can submit its own application and register evidence only for an uploaded private object.
set role authenticated;
set request.jwt.claim.sub = :'provider_user_id';
select public.submit_provider_application(
  'Phase 3 Workshop','A workshop providing vehicle inspection and repair services.',
  array['vehicle_repair']::text[],'provider@example.test','+201000000000','Cairo'
) as test_application_id \gset
insert into storage.objects(bucket_id,name) values
 ('nota-provider-evidence', :'provider_user_id' || '/evidence.pdf');
select public.add_provider_application_evidence(
  :'provider_user_id' || '/evidence.pdf','evidence.pdf','application/pdf',1024
) as test_evidence_id \gset
select public.ok((select count(*)=1 from public.provider_applications where id=:'test_application_id'::uuid and status='pending_review'),'provider application enters pending review');
select public.ok((select count(*)=1 from public.provider_application_evidence where id=:'test_evidence_id'::uuid),'uploaded evidence is registered');
select public.ok((select count(*)=1 from storage.objects where bucket_id='nota-provider-evidence' and name=:'provider_user_id' || '/evidence.pdf'),'provider can read its own registered evidence file');
reset role;
select public.ok((select public=false from storage.buckets where id='nota-provider-evidence'),'provider evidence bucket is private');
set role authenticated;
set request.jwt.claim.sub = :'provider_user_id';
set request.jwt.claim.sub = :'asset_owner_id';
select public.ok((select count(*)=0 from storage.objects where bucket_id='nota-provider-evidence'),'unrelated asset owner cannot read provider evidence files');
select public.ok((select count(*)=0 from public.provider_application_evidence),'unrelated asset owner cannot read provider evidence metadata');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000001b';
select public.ok((select count(*)=1 from storage.objects where bucket_id='nota-provider-evidence' and name=:'provider_user_id' || '/evidence.pdf'),'admin can read provider evidence for review');
set request.jwt.claim.sub = :'provider_user_id';
select public.rejected(
  format('select public.add_provider_application_evidence(%L,%L,%L,%s)', :'provider_user_id' || '/missing.pdf','missing.pdf','application/pdf',1024),
  '22023','evidence metadata cannot reference a missing Storage object'
);
select public.rejected(
  format('select public.review_provider_application(%L,%L,%L)', :'test_application_id','approved','self approval attempt'),
  '42501','provider cannot approve its own application'
);
select public.ok(not public.is_platform_admin(),'ordinary provider is not a platform admin');
reset role;

-- A provider cannot approve itself or be granted access before approval.
set role authenticated;
set request.jwt.claim.sub = :'asset_owner_id';
select public.rejected(
  format('select public.grant_provider_asset_access(%L,%L)', :'test_asset_id', :'test_provider_id'),
  '42501','unverified provider cannot receive asset access'
);
reset role;

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000001b';
select public.ok(public.is_platform_admin(),'platform admin role check returns true');
select public.review_provider_application(:'test_application_id'::uuid,'approved','Evidence reviewed for test.');
reset role;
select public.ok((select status='verified' from public.providers where id=:'test_provider_id'::uuid),'admin approval verifies the provider');
select public.ok((select count(*)=1 from public.provider_status_history where provider_id=:'test_provider_id'::uuid and new_status='verified'),'provider status change is audited');

-- Exercise least-privilege service-record scopes on the owner-created asset.
set role authenticated;
set request.jwt.claim.sub = :'asset_owner_id';
select public.grant_provider_asset_access(:'test_asset_id'::uuid,:'test_provider_id'::uuid) as private_authorization_id \gset
select public.ok((select scopes=array['service_record_create']::text[] from public.provider_asset_authorizations where id=:'private_authorization_id'::uuid),'default authorization permits private service records only');
select public.ok((select count(*)=1 from public.provider_asset_authorizations where id=:'private_authorization_id'::uuid),'asset owner can view provider authorizations');
select public.rejected(
  format('select public.grant_provider_asset_access(%L,%L)', :'test_asset_id', :'test_provider_id'),
  '23505','duplicate active provider authorization is rejected'
);
reset role;

set role authenticated;
set request.jwt.claim.sub = :'provider_user_id';
select public.rejected(
  format('select public.create_provider_service_record(%L,%L,%L,%L,%L,null,true)', :'test_asset_id','inspection',current_date::text,'A detailed inspection was completed.','Public summary without consent'),
  '42501','provider cannot publish a public summary without owner consent'
);
select public.create_provider_service_record(
  :'test_asset_id'::uuid,'inspection',current_date,'A detailed inspection was completed.',
  'Private-only summary',null,false
) as private_service_record_id \gset
select public.ok((select count(*)=1 from public.service_records where id=:'private_service_record_id'::uuid and not is_public),'provider can create a private service record with owner consent');
select public.amend_provider_service_record(
  :'private_service_record_id'::uuid,'Correcting a descriptive detail.',
  '{"description":"A detailed inspection was completed and recorded."}'::jsonb
) as amendment_id \gset
select public.ok((select count(*)=1 from public.service_record_amendments where id=:'amendment_id'::uuid),'provider corrections are appended as amendments');
select public.rejected(
  format('select public.amend_provider_service_record(%L,%L,%L::jsonb)', :'private_service_record_id','Invalid field correction','{"service_date":"2099-01-01"}'),
  '22023','provider amendments reject unsupported fields'
);
reset role;
set role authenticated;
set request.jwt.claim.sub = :'asset_owner_id';
select public.ok((select count(*)=1 from public.service_records where id=:'private_service_record_id'::uuid),'asset owner can read private provider service records');
select public.ok((select count(*)=1 from public.service_record_amendments where id=:'amendment_id'::uuid),'asset owner can read append-only corrections');
reset role;
set role authenticated;
set request.jwt.claim.sub = :'provider_user_id';
select public.denied(format('update public.service_records set description=%L where id=%L','Changed in place',:'private_service_record_id'),'service records cannot be edited in place');
select public.denied(format('delete from public.service_record_amendments where id=%L',:'amendment_id'),'amendments cannot be deleted');
reset role;

-- Owner revocation takes effect immediately.
set role authenticated;
set request.jwt.claim.sub = :'asset_owner_id';
select public.revoke_provider_asset_access(:'private_authorization_id'::uuid);
reset role;
set role authenticated;
set request.jwt.claim.sub = :'provider_user_id';
select public.rejected(
  format('select public.create_provider_service_record(%L,%L,%L,%L,null,null,false)', :'test_asset_id','inspection',current_date::text,'A second inspection after revocation.'),
  '42501','revoked authorization cannot create new service records'
);
select public.denied('select private.provider_can_access_asset(' || quote_literal(:'test_asset_id') || '::uuid,' || quote_literal(:'test_provider_id') || '::uuid,''service_record_create'')','provider authorization helper is not directly executable by clients');
reset role;

-- Public summaries require a separate, explicit owner-granted scope.
set role authenticated;
set request.jwt.claim.sub = :'asset_owner_id';
select public.grant_provider_asset_access(
  :'test_asset_id'::uuid,:'test_provider_id'::uuid,null,
  array['service_record_create','service_record_public_summary']::text[]
) as public_authorization_id \gset
reset role;
set role authenticated;
set request.jwt.claim.sub = :'provider_user_id';
select public.create_provider_service_record(
  :'test_asset_id'::uuid,'repair',current_date,'The authorized repair was completed and documented.',
  'A public summary approved by the asset owner.',null,true
) as public_service_record_id \gset
select public.ok((select scopes @> array['service_record_public_summary']::text[] from public.provider_asset_authorizations where id=:'public_authorization_id'::uuid),'public summary scope is stored on the authorization');
set role anon;
select public.ok(jsonb_array_length(public.get_public_asset_passport(:'test_asset_token')->'service_history')=1,'only the owner-authorized public service summary appears on the passport');
reset role;

-- RPC execution and table-level access must remain tightly scoped.
do $check$
declare
  t text;
  f text;
begin
  foreach t in array array[
    'provider_applications','provider_application_evidence','provider_status_history',
    'provider_asset_authorizations','service_records','service_record_amendments'
  ] loop
    if not exists (
      select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='public' and c.relname=t and c.relrowsecurity
    ) then raise exception 'RLS is not enabled on %', t; end if;
  end loop;
  foreach f in array array[
    'submit_provider_application(text,text,text[],text,text,text)',
    'review_provider_application(uuid,text,text)',
    'grant_provider_asset_access(uuid,uuid,timestamp with time zone,text[])',
    'revoke_provider_asset_access(uuid)',
    'create_provider_service_record(uuid,text,date,text,text,text,boolean)',
    'amend_provider_service_record(uuid,text,jsonb)',
    'add_provider_application_evidence(text,text,text,bigint)',
    'list_verified_providers()',
    'list_my_authorized_assets()',
    'is_platform_admin()'
  ] loop
    if has_function_privilege('anon', f, 'EXECUTE') then raise exception 'anon can execute restricted RPC %', f; end if;
    if not has_function_privilege('authenticated', f, 'EXECUTE') then raise exception 'authenticated cannot execute RPC %', f; end if;
  end loop;
  if has_function_privilege('authenticated','private.provider_can_access_asset(uuid,uuid,text)','EXECUTE') then
    raise exception 'authenticated can directly execute private provider authorization helper';
  end if;
  if has_table_privilege('authenticated','public.service_records','INSERT')
     or has_table_privilege('authenticated','public.service_record_amendments','INSERT')
     or has_table_privilege('authenticated','public.provider_asset_authorizations','INSERT') then
    raise exception 'authenticated has direct write access to protected Phase 3 tables';
  end if;
  if not has_function_privilege('anon','public.get_public_asset_passport(text)','EXECUTE') then
    raise exception 'anonymous public passport access was unintentionally removed';
  end if;
end
$check$;

select 'Phase 3 integration and privilege checks passed' as result;
