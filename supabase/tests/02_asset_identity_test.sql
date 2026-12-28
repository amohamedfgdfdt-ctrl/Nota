\set ON_ERROR_STOP on
\set QUIET on

insert into auth.users(id, email, raw_user_meta_data) values
 ('00000000-0000-0000-0000-00000000000e','phase2-owner@example.test','{"display_name":"Phase 2 Owner","account_type":"individual"}'),
 ('00000000-0000-0000-0000-00000000000f','phase2-other@example.test','{"display_name":"Other User","account_type":"individual"}');

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000e';
select public.register_asset('electronics', 'Private asset', p_serial_number => 'SERIAL-PRIVATE-9981') as private_registration \gset
select (:'private_registration'::jsonb ->> 'asset_id') as private_asset_id \gset
select (:'private_registration'::jsonb ->> 'qr_token') as private_token \gset
select nota_id as private_nota_id from public.assets where id = :'private_asset_id'::uuid \gset
select public.register_asset('vehicles', 'Public passport asset', p_brand => 'Demo', p_is_public => true) as public_registration \gset
select (:'public_registration'::jsonb ->> 'asset_id') as public_asset_id \gset
select (:'public_registration'::jsonb ->> 'qr_token') as public_token \gset
select nota_id as public_nota_id from public.assets where id = :'public_asset_id'::uuid \gset

reset role;
select encode(extensions.digest(convert_to(:'private_token','UTF8'),'sha256'),'hex') as private_token_hash \gset
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000e';

-- Diagnose the exact Storage RLS predicates before attempting the write.
select public.ok(auth.uid() = '00000000-0000-0000-0000-00000000000e'::uuid, 'storage test has authenticated owner claim');
select public.ok((storage.foldername(:'private_nota_id' || '/manual.pdf'))[1] = :'private_nota_id', 'storage foldername returns the expected NOTA folder');
select public.ok(private.can_manage_asset(:'private_asset_id'::uuid), 'storage policy owner-management predicate passes');
select public.ok(exists(select 1 from public.assets where id = :'private_asset_id'::uuid), 'storage policy can see the owned asset row');
select public.ok(exists (
  select 1 from public.assets a
  where a.nota_id = (storage.foldername(:'private_nota_id' || '/manual.pdf'))[1]
    and private.can_manage_asset(a.id)
    and ('nota-private-asset-files' <> 'nota-public-asset-images' or a.is_public)
), 'full storage INSERT policy expression passes for private asset');
do $nota$
declare p record; r record;
begin
  select relrowsecurity, relforcerowsecurity into r
  from pg_class where oid='storage.objects'::regclass;
  raise notice 'storage objects RLS enabled=%, forced=%', r.relrowsecurity, r.relforcerowsecurity;
  for p in select policyname, permissive, roles, cmd, qual, with_check
    from pg_policies where schemaname='storage' and tablename='objects'
  loop
    raise notice 'storage policy: name=%, permissive=%, roles=%, cmd=%, using=%, check=%',
      p.policyname, p.permissive, p.roles, p.cmd, p.qual, p.with_check;
  end loop;
end $nota$;
-- Storage object writes must be scoped to the caller's current asset and correct folder.
insert into storage.objects(bucket_id, name) values ('nota-private-asset-files', :'private_nota_id' || '/manual.pdf');
insert into storage.objects(bucket_id, name) values ('nota-public-asset-images', :'public_nota_id' || '/cover.webp');
select public.denied(format('insert into storage.objects(bucket_id,name) values (%L,%L)', 'nota-public-asset-images', :'private_nota_id' || '/not-public.webp'), 'cannot put images in a public bucket for a private asset');
select public.ok((select count(*) = 1 from storage.objects where bucket_id = 'nota-private-asset-files' and name = :'private_nota_id' || '/manual.pdf'), 'owner can read private uploads for their asset');

select public.ok((select count(*) = 1 from public.assets where id = :'private_asset_id'::uuid), 'owner can read own asset');
select public.ok((select count(*) = 1 from public.asset_owners where asset_id = :'private_asset_id'::uuid and ended_at is null), 'asset has one active owner row');
select public.ok((select nota_id ~ '^NT-[0-9A-F]{32}$' and length(nota_id) = 35 from public.assets where id = :'private_asset_id'::uuid), 'asset gets a 128-bit random permanent identifier');
select public.ok((select count(*) = 1 from public.asset_events where asset_id = :'private_asset_id'::uuid and event_type = 'asset_registered'), 'registration creates an append-only event');
reset role;
select public.ok((select count(*) = 1 from public.asset_qr_tokens where asset_id = :'private_asset_id'::uuid and encode(token_hash,'hex') = :'private_token_hash'), 'only the SHA-256 QR token digest is persisted');
select public.ok((select count(*) = 0 from public.asset_qr_tokens where asset_id = :'private_asset_id'::uuid and token_hash = convert_to(:'private_token','UTF8')), 'raw QR token is not persisted');
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000e';
select public.ok(public.get_accessible_asset_by_qr(:'private_token') = :'private_asset_id'::uuid, 'private QR resolves to details for its owner');
select public.denied(format('update public.assets set nota_id = %L where id = %L', 'NT-OVERWRITE', :'private_asset_id'), 'permanent NOTA ID cannot be changed by the client');
select public.denied(format('update public.assets set is_public = true where id = %L', :'private_asset_id'), 'publication cannot be silently enabled after registration');
select public.denied($$insert into public.assets(category_id, created_by, name) values (gen_random_uuid(), auth.uid(), 'forged')$$, 'client cannot bypass the registration RPC');
select public.denied($$insert into public.asset_owners(asset_id, owner_user_id) values (gen_random_uuid(), auth.uid())$$, 'client cannot forge ownership rows');

set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000f';
select public.denied(format('insert into storage.objects(bucket_id,name) values (%L,%L)', 'nota-private-asset-files', :'private_nota_id' || '/forbidden.pdf'), 'another user cannot upload into this owner asset storage path');
select public.ok((select count(*) = 0 from public.assets), 'another user cannot read this owner assets');
select public.ok(public.get_accessible_asset_by_qr(:'private_token') is null, 'another user cannot resolve a private QR');
reset role;

set role anon;
select public.denied($$select * from public.assets$$, 'anonymous cannot read asset table');
select public.denied($$select * from public.asset_owners$$, 'anonymous cannot read ownership table');
select public.denied($$select * from public.asset_qr_tokens$$, 'anonymous cannot read QR token table');
select public.denied($$select public.get_accessible_asset_by_qr('not-a-real-token')$$, 'anonymous cannot resolve private QR identifiers');
select public.ok(public.get_public_asset_passport(null) is null, 'invalid QR token returns no passport');
select public.ok(public.get_public_asset_passport(:'public_token') is not null, 'public QR token resolves to a passport');
select public.ok(not (public.get_public_asset_passport(:'public_token') ? 'serial_number'), 'public passport never returns serial numbers');
select public.ok(not (public.get_public_asset_passport(:'public_token') ? 'owner_user_id'), 'public passport never returns owner identifiers');
select public.ok(public.get_public_asset_passport(:'public_token') ->> 'ownership_status' = 'current', 'public passport shows a non-identifying ownership status');
select public.ok(public.get_public_asset_passport(:'private_token') is null, 'private assets have no public passport');
reset role;

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000e';
select public.rotate_asset_qr(:'public_asset_id'::uuid) as rotated_token \gset
reset role;

set role anon;
select public.ok(public.get_public_asset_passport(:'public_token') is null, 'rotating QR revokes the previous token');
select public.ok(public.get_public_asset_passport(:'rotated_token') is not null, 'rotated QR resolves to the public passport');
reset role;

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000e';
select public.archive_asset(:'public_asset_id'::uuid);
reset role;
set role anon;
select public.ok(public.get_public_asset_passport(:'rotated_token') is null, 'archived asset passport becomes unavailable');
reset role;

set role service_role;
select public.denied(format('update public.assets set nota_id = %L where id = %L', 'NT-OVERWRITE', :'private_asset_id'), 'database trigger blocks privileged permanent-ID changes');
select public.denied(format('update public.assets set is_public = true where id = %L', :'private_asset_id'), 'database trigger blocks privileged publication changes');
select public.denied($$update public.asset_events set details = '{}'::jsonb$$, 'service role cannot edit asset events');
select public.denied($$delete from public.asset_events$$, 'service role cannot delete asset events');
select public.denied($$truncate public.asset_events$$, 'service role cannot truncate asset events');
reset role;
