-- Phase 3 migration and privilege regression checks; runs only on a throwaway local PostgreSQL cluster.
do $$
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
    ) then
      raise exception 'RLS is not enabled on %', t;
    end if;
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
    'list_my_authorized_assets()'
  ] loop
    if has_function_privilege('anon', f, 'EXECUTE') then
      raise exception 'anon can execute restricted RPC %', f;
    end if;
    if not has_function_privilege('authenticated', f, 'EXECUTE') then
      raise exception 'authenticated cannot execute RPC %', f;
    end if;
  end loop;

  if has_table_privilege('authenticated','public.service_records','INSERT')
     or has_table_privilege('authenticated','public.service_record_amendments','INSERT')
     or has_table_privilege('authenticated','public.provider_asset_authorizations','INSERT') then
    raise exception 'authenticated has direct write access to protected Phase 3 tables';
  end if;

  if not has_function_privilege('anon','public.get_public_asset_passport(text)','EXECUTE') then
    raise exception 'anonymous public passport access was unintentionally removed';
  end if;
end $$;

select 'Phase 3 RLS and privilege checks passed' as result;
