-- Monetization is paused and removed from the active NOTA product until a future review.
-- The catalog contains only four seed plans; there are no provider requests or enterprise inquiries.
drop function if exists public.list_public_subscription_plans();
drop table if exists public.provider_plan_requests;
drop table if exists public.enterprise_inquiries;
drop table if exists public.subscription_plans;
