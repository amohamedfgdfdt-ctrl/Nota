-- Provider plan catalog and sales-intent records.
-- This migration does not enable payment capture or grant paid entitlements.
create table public.subscription_plans (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z][a-z0-9_]{2,49}$'),
  audience text not null check (audience in ('individual','provider','enterprise')),
  name_en text not null check (char_length(btrim(name_en)) between 2 and 80),
  name_ar text not null check (char_length(btrim(name_ar)) between 2 and 100),
  description_en text not null default '' check (char_length(description_en) <= 500),
  description_ar text not null default '' check (char_length(description_ar) <= 500),
  price_amount numeric(12,2) check (price_amount is null or price_amount >= 0),
  currency text not null default 'EGP' check (currency ~ '^[A-Z]{3}$'),
  billing_interval text not null default 'monthly' check (billing_interval in ('none','monthly','yearly','custom')),
  features_en text[] not null default '{}',
  features_ar text[] not null default '{}',
  is_active boolean not null default true,
  sort_order integer not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);

create index subscription_plans_public_order_idx
  on public.subscription_plans (is_active, sort_order, audience);

insert into public.subscription_plans
  (code,audience,name_en,name_ar,description_en,description_ar,price_amount,currency,billing_interval,features_en,features_ar,sort_order)
values
  ('individual_free','individual','Individual','الأفراد',
   'Keep a permanent identity and record for the assets you own or manage.',
   'احتفظ بهوية وسجل دائمين للأصول التي تملكها أو تديرها.',
   0,'EGP','none',
   array['Register assets and create permanent NOTA IDs','Generate QR passports','Control what asset information is shared'],
   array['تسجيل الأصول وإنشاء معرّفات NOTA دائمة','إنشاء جوازات QR','التحكم في المعلومات التي تتم مشاركتها عن الأصل'],10),
  ('provider_free','provider','Provider Free','مقدم الخدمة المجانية',
   'Start your provider profile and participate in the NOTA network.',
   'ابدأ ملف مقدم الخدمة وشارك في شبكة NOTA.',
   0,'EGP','none',
   array['Submit a provider verification application','Create attributed service records after owner authorization','Manage your provider profile'],
   array['تقديم طلب اعتماد مقدم الخدمة','إنشاء سجلات خدمة منسوبة إليك بعد موافقة المالك','إدارة ملف مقدم الخدمة'],20),
  ('provider_pro','provider','Provider Professional','مقدم الخدمة الاحترافية',
   'An upcoming paid tier. Price and included features are configured by NOTA administrators.',
   'خطة مدفوعة قادمة. يحدد مسؤولو NOTA سعرها ومزاياها.',
   null,'EGP','monthly',
   array[]::text[],array[]::text[],30),
  ('enterprise_custom','enterprise','Enterprise','المؤسسات والشركات',
   'Custom scope and pricing discussed with NOTA.',
   'يُحدد نطاق العمل والسعر بالاتفاق مع NOTA.',
   null,'EGP','custom',
   array[]::text[],array[]::text[],40)
on conflict (code) do nothing;

alter table public.subscription_plans enable row level security;
revoke all on table public.subscription_plans from anon, authenticated;
grant select on table public.subscription_plans to anon, authenticated;
grant insert, update on table public.subscription_plans to authenticated;

create policy subscription_plans_anon_read
  on public.subscription_plans for select to anon
  using (is_active);
create policy subscription_plans_authenticated_read
  on public.subscription_plans for select to authenticated
  using (is_active or private.is_admin());
create policy subscription_plans_admin_insert
  on public.subscription_plans for insert to authenticated
  with check (private.is_admin());
create policy subscription_plans_admin_update
  on public.subscription_plans for update to authenticated
  using (private.is_admin())
  with check (private.is_admin());

create table public.provider_plan_requests (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.providers(id) on delete restrict,
  plan_id uuid not null references public.subscription_plans(id) on delete restrict,
  requested_by uuid not null references auth.users(id),
  status text not null default 'pending' check (status in ('pending','contacted','closed')),
  requested_price numeric(12,2) check (requested_price is null or requested_price >= 0),
  currency text not null default 'EGP' check (currency ~ '^[A-Z]{3}$'),
  billing_interval text not null check (billing_interval in ('monthly','yearly','custom')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  review_note text check (review_note is null or char_length(review_note) <= 1000)
);

create unique index provider_plan_one_pending_request_idx
  on public.provider_plan_requests(provider_id) where status = 'pending';
create index provider_plan_requests_admin_queue_idx
  on public.provider_plan_requests(status, created_at);

alter table public.provider_plan_requests enable row level security;
revoke all on table public.provider_plan_requests from anon, authenticated;
grant select, insert, update on table public.provider_plan_requests to authenticated;

create policy provider_plan_requests_read
  on public.provider_plan_requests for select to authenticated
  using (
    requested_by = auth.uid()
    or exists (select 1 from public.providers p where p.id = provider_id and p.owner_user_id = auth.uid())
    or private.is_admin()
  );
create policy provider_plan_requests_insert
  on public.provider_plan_requests for insert to authenticated
  with check (
    requested_by = auth.uid()
    and status = 'pending'
    and exists (
      select 1 from public.providers p
      where p.id = provider_id and p.owner_user_id = auth.uid() and p.status = 'verified'
    )
    and exists (
      select 1 from public.subscription_plans sp
      where sp.id = plan_id and sp.audience = 'provider' and sp.is_active
        and sp.price_amount is not distinct from requested_price
        and sp.currency = provider_plan_requests.currency
        and sp.billing_interval = provider_plan_requests.billing_interval
    )
  );
create policy provider_plan_requests_admin_update
  on public.provider_plan_requests for update to authenticated
  using (private.is_admin())
  with check (private.is_admin());

create table public.enterprise_inquiries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  organization_name text not null check (char_length(btrim(organization_name)) between 2 and 160),
  contact_email text not null check (char_length(btrim(contact_email)) between 5 and 254),
  message text not null check (char_length(btrim(message)) between 10 and 2000),
  status text not null default 'new' check (status in ('new','contacted','closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  review_note text check (review_note is null or char_length(review_note) <= 1000)
);

create index enterprise_inquiries_admin_queue_idx
  on public.enterprise_inquiries(status, created_at);

alter table public.enterprise_inquiries enable row level security;
revoke all on table public.enterprise_inquiries from anon, authenticated;
grant select, insert, update on table public.enterprise_inquiries to authenticated;

create policy enterprise_inquiries_read
  on public.enterprise_inquiries for select to authenticated
  using (user_id = auth.uid() or private.is_admin());
create policy enterprise_inquiries_insert
  on public.enterprise_inquiries for insert to authenticated
  with check (
    user_id = auth.uid()
    and status = 'new'
    and exists (select 1 from public.profiles pr where pr.id = auth.uid() and pr.account_type = 'business')
  );
create policy enterprise_inquiries_admin_update
  on public.enterprise_inquiries for update to authenticated
  using (private.is_admin())
  with check (private.is_admin());

create function public.list_public_subscription_plans()
returns table (
  id uuid, code text, audience text, name_en text, name_ar text,
  description_en text, description_ar text, price_amount numeric,
  currency text, billing_interval text, features_en text[], features_ar text[],
  sort_order integer
)
language sql stable security invoker set search_path = ''
as $function$
  select sp.id,sp.code,sp.audience,sp.name_en,sp.name_ar,
    sp.description_en,sp.description_ar,sp.price_amount,
    sp.currency,sp.billing_interval,sp.features_en,sp.features_ar,sp.sort_order
  from public.subscription_plans sp
  where sp.is_active
  order by sp.sort_order,sp.name_en
$function$;

revoke all on function public.list_public_subscription_plans() from public;
grant execute on function public.list_public_subscription_plans() to anon, authenticated;

comment on table public.subscription_plans is
  'Public pricing catalog. Paid prices are admin-configurable; catalog entries do not themselves grant entitlements.';
comment on table public.provider_plan_requests is
  'Provider sales-intent requests only. A request is not a subscription or proof of payment.';
comment on table public.enterprise_inquiries is
  'Private enterprise quote requests visible to the submitting user and platform administrators.';
