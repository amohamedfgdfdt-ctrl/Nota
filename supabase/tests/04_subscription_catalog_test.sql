-- Subscription catalog and sales-request access control tests.
\set ON_ERROR_STOP on
\set QUIET on

insert into auth.users(id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-00000000002a','billing-provider@example.test','{"display_name":"Billing Provider","account_type":"provider","provider_kind":"workshop"}'),
 ('00000000-0000-0000-0000-00000000002b','billing-business@example.test','{"display_name":"Billing Business","account_type":"business","organization_name":"Billing Business"}'),
 ('00000000-0000-0000-0000-00000000002c','billing-admin@example.test','{"display_name":"Billing Admin","account_type":"individual"}'),
 ('00000000-0000-0000-0000-00000000002d','billing-stranger@example.test','{"display_name":"Billing Stranger","account_type":"individual"}');
insert into public.platform_admins(user_id) values ('00000000-0000-0000-0000-00000000002c');
update public.providers set status='verified' where owner_user_id='00000000-0000-0000-0000-00000000002a';
insert into public.subscription_plans
 (code,audience,name_en,name_ar,description_en,description_ar,price_amount,currency,billing_interval,is_active)
values ('hidden_test_plan','provider','Hidden test plan','خطة مخفية','Hidden','مخفي',10,'EGP','monthly',false);

select id as provider_id from public.providers where owner_user_id='00000000-0000-0000-0000-00000000002a' \gset
select id as pro_plan_id from public.subscription_plans where code='provider_pro' \gset
select id as enterprise_plan_id from public.subscription_plans where code='enterprise_custom' \gset
set test.provider_id = :'provider_id';
set test.pro_plan_id = :'pro_plan_id';

-- Public visitors can read only active catalog entries, never write plans.
set role anon;
do $test$
begin
  if (select count(*) from public.list_public_subscription_plans()) <> 4 then
    raise exception 'public catalog should expose the four active seeded plans';
  end if;
  if has_table_privilege('anon','public.subscription_plans','INSERT,UPDATE,DELETE') then
    raise exception 'anon has write privileges on subscription_plans';
  end if;
  if has_function_privilege('anon','public.list_public_subscription_plans()','EXECUTE') is false then
    raise exception 'anon cannot execute public catalog RPC';
  end if;
end
$test$;
reset role;

-- A verified provider can request the professional plan; request is not a paid subscription.
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000002a';
insert into public.provider_plan_requests(provider_id,plan_id,requested_by,billing_interval)
values (current_setting('test.provider_id')::uuid, current_setting('test.pro_plan_id')::uuid, auth.uid(), 'monthly');
do $test$
begin
  if (select count(*) from public.provider_plan_requests where requested_by=auth.uid()) <> 1 then
    raise exception 'provider cannot read its own plan request';
  end if;
end
$test$;
reset role;

-- A different signed-in user cannot see or create requests for the provider.
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000002d';
do $test$
begin
  if (select count(*) from public.provider_plan_requests) <> 0 then
    raise exception 'unrelated user can read another provider plan request';
  end if;
  begin
    insert into public.provider_plan_requests(provider_id,plan_id,requested_by,billing_interval)
    values (current_setting('test.provider_id')::uuid, current_setting('test.pro_plan_id')::uuid, auth.uid(), 'monthly');
    raise exception 'unrelated user was allowed to create a provider plan request';
  exception when insufficient_privilege then
    null;
  end;
end
$test$;
reset role;

-- Only business accounts can submit enterprise enquiries.
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000002b';
insert into public.enterprise_inquiries(user_id,organization_name,contact_email,message)
values (auth.uid(),'Billing Business','contact@example.test','We would like to discuss an enterprise plan.');
do $test$
begin
  if (select count(*) from public.enterprise_inquiries where user_id=auth.uid()) <> 1 then
    raise exception 'business user cannot read its own enterprise inquiry';
  end if;
end
$test$;
reset role;

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000002d';
do $test$
begin
  begin
    insert into public.enterprise_inquiries(user_id,organization_name,contact_email,message)
    values (auth.uid(),'Not a business','stranger@example.test','This should not be allowed.');
    raise exception 'individual account was allowed to create enterprise enquiry';
  exception when insufficient_privilege then
    null;
  end;
end
$test$;
reset role;

-- Admin can edit prices and manage request statuses; ordinary users cannot.
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000002c';
update public.subscription_plans set price_amount=125 where code='provider_pro';
update public.provider_plan_requests set status='contacted' where provider_id=current_setting('test.provider_id')::uuid;
do $test$
begin
  if (select price_amount from public.subscription_plans where code='provider_pro') <> 125 then
    raise exception 'admin could not update provider plan price';
  end if;
  if (select status from public.provider_plan_requests where provider_id=current_setting('test.provider_id')::uuid) <> 'contacted' then
    raise exception 'admin could not update provider plan request status';
  end if;
  if (select count(*) from public.enterprise_inquiries) <> 1 then
    raise exception 'admin cannot review enterprise inquiries';
  end if;
end
$test$;
reset role;

do $check$
declare t text;
begin
  foreach t in array array['subscription_plans','provider_plan_requests','enterprise_inquiries'] loop
    if not exists (
      select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='public' and c.relname=t and c.relrowsecurity
    ) then raise exception 'RLS is not enabled on %', t; end if;
  end loop;
  if has_table_privilege('authenticated','public.provider_plan_requests','DELETE') then
    raise exception 'authenticated can delete provider plan requests';
  end if;
  if has_table_privilege('authenticated','public.enterprise_inquiries','DELETE') then
    raise exception 'authenticated can delete enterprise inquiries';
  end if;
end
$check$;

select 'Subscription catalog and sales-request security checks passed' as result;
