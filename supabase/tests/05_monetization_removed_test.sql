-- Verify that subscription/pricing infrastructure is absent from the active schema.
\set ON_ERROR_STOP on
\set QUIET on

do $check$
begin
  if to_regclass('public.subscription_plans') is not null then
    raise exception 'subscription_plans should be removed';
  end if;
  if to_regclass('public.provider_plan_requests') is not null then
    raise exception 'provider_plan_requests should be removed';
  end if;
  if to_regclass('public.enterprise_inquiries') is not null then
    raise exception 'enterprise_inquiries should be removed';
  end if;
  if to_regprocedure('public.list_public_subscription_plans()') is not null then
    raise exception 'list_public_subscription_plans should be removed';
  end if;
end
$check$;

select 'Monetization removal checks passed' as result;
