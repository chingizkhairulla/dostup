-- The moderation queue accepts both product and storefront reports.
create table if not exists public.product_reports (
  id uuid primary key default gen_random_uuid(),
  product_id uuid references public.products(id) on delete set null,
  user_id uuid,
  reporter_name text,
  reporter_contact text,
  reason text not null,
  description text,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by text
);
grant select, insert, update on public.product_reports to service_role;
revoke insert on public.product_reports from anon, authenticated, public;
alter table public.product_reports enable row level security;
alter table public.product_reports
  alter column product_id drop not null,
  add column if not exists seller_handle text,
  add column if not exists seller_name text,
  add column if not exists creator_account_id uuid references public.creator_accounts(id) on delete set null,
  add column if not exists reporter_profile_id uuid references public.profiles(id) on delete set null,
  add column if not exists target_type text not null default 'product' check (target_type in ('product', 'account'));

-- One click produces at most one greeting, even if the browser retries.
create function public.contact_storefront_seller(p_handle text, p_buyer uuid, p_request uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  seller_account uuid;
  thread uuid;
  sent_at timestamptz;
begin
  select ca.id into seller_account
  from public.creator_accounts ca
  join public.profiles seller on seller.id = ca.profile_id
  join public.profiles buyer on buyer.id = p_buyer and buyer.type = 'buyer'
  where seller.handle = lower(btrim(p_handle))
    and seller.type in ('creator', 'school')
    and (buyer.auth_user_id is null or seller.auth_user_id is distinct from buyer.auth_user_id);

  if seller_account is null then
    return null;
  end if;

  insert into public.direct_threads (creator_account_id, buyer_profile_id)
  values (seller_account, p_buyer)
  on conflict (creator_account_id, buyer_profile_id) do nothing;

  select id into thread
  from public.direct_threads
  where creator_account_id = seller_account and buyer_profile_id = p_buyer
  for update;

  insert into public.direct_messages (id, thread_id, sender, text)
  values (p_request, thread, 'buyer', 'Здравствуйте!')
  on conflict (id) do nothing
  returning created_at into sent_at;

  if found then
    update public.direct_threads
    set last_message_at = sent_at,
        last_message_preview = 'Здравствуйте!',
        unread_for_creator = unread_for_creator + 1
    where id = thread;
  end if;
  return seller_account;
end;
$$;
revoke all on function public.contact_storefront_seller(text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.contact_storefront_seller(text, uuid, uuid) to service_role;

alter table public.products add column reprice_renewals boolean not null default false;
alter table public.subscriptions add column next_price numeric check (next_price >= 0);
alter table public.simple_purchases
  add column pricing_option_id text,
  add column pricing_payment_type text check (pricing_payment_type in ('recurring', 'one_time')),
  add column renewal_price numeric check (renewal_price >= 0);

create table public.subscription_price_notifications (
  id uuid primary key default gen_random_uuid(),
  buyer_profile_id uuid not null references public.profiles(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  product_title text not null,
  price numeric not null check (price >= 0),
  created_at timestamptz not null default now()
);
create index subscription_price_notifications_buyer_date_idx
  on public.subscription_price_notifications (buyer_profile_id, created_at desc);
grant select, insert on public.subscription_price_notifications to service_role;
revoke all on public.subscription_price_notifications from public, anon, authenticated;
alter table public.subscription_price_notifications enable row level security;

-- Each customer renews the access option they bought. Legacy orders used the
-- primary option and did not carry an option ID.
create function public.product_price_audience(p_product uuid, p_option_ids text[])
returns table (buyer_count integer, active_count integer)
language sql
stable
security invoker
set search_path = ''
as $$
  with primary_option as (
    select coalesce(p.pricing_options->0->>'id', '') as id
    from public.products p where p.id = p_product
  ), purchases as (
    select sp.buyer_profile_id, sp.simple_user_id, sp.amount, sp.access_expires_at, sp.created_at, sp.id,
      coalesce(sp.pricing_option_id, po.id) as option_id, sp.pricing_payment_type
    from public.simple_purchases sp cross join primary_option po
    where sp.product_id = p_product and sp.status = 'completed' and not coalesce(sp.is_trial, false)
  ), latest_purchases as (
    select distinct on (p.buyer_profile_id) p.*
    from purchases p
    where p.buyer_profile_id is not null
    order by p.buyer_profile_id, p.created_at desc, p.id
  ), product_subscriptions as (
    select s.buyer_profile_id, s.status, s.current_period_end, coalesce(p.option_id, po.id) as option_id
    from public.subscriptions s cross join primary_option po
    left join latest_purchases p on p.buyer_profile_id = s.buyer_profile_id
    where s.product_id = p_product
  ), active as (
    select buyer_profile_id from product_subscriptions
    where status = 'active' and current_period_end > now() and option_id = any(p_option_ids)
    union
    select p.buyer_profile_id from latest_purchases p
    where p.buyer_profile_id is not null and p.amount > 0
      and p.option_id = any(p_option_ids) and p.pricing_payment_type is distinct from 'one_time'
      and (p.access_expires_at is null or p.access_expires_at > now())
      and not exists (select 1 from product_subscriptions s where s.buyer_profile_id = p.buyer_profile_id)
  )
  select
    (select count(*)::integer from (
      select coalesce(buyer_profile_id, simple_user_id) as id from purchases
      union select buyer_profile_id from product_subscriptions
    ) as buyers where id is not null),
    (select count(*)::integer from active);
$$;
revoke all on function public.product_price_audience(uuid, text[]) from public, anon, authenticated;
grant execute on function public.product_price_audience(uuid, text[]) to service_role;

-- Update renewal terms and record buyer notifications with the product edit.
-- The paid period and the recorded purchase amount are preserved.
create function public.apply_renewal_price_change()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  old_primary_id text := coalesce(old.pricing_options->0->>'id', '');
  previous_options jsonb := coalesce(nullif(old.pricing_options, '[]'::jsonb), jsonb_build_array(
    jsonb_build_object('id', '', 'price', old.price, 'payment_type',
      case when old.billing_period is not null then 'recurring' else old.payment_type end)));
  next_primary jsonb := coalesce(new.pricing_options->0,
    jsonb_build_object('price', new.price, 'payment_type',
      case when new.billing_period is not null then 'recurring' else new.payment_type end));
begin
  new.reprice_renewals := false;
  if old.price <= 0 or new.price <= 0 then
    return new;
  end if;

  with changed_options as (
    select prev.value->>'id' as option_id, (next.value->>'price')::numeric as price
    from jsonb_array_elements(previous_options) prev
    join jsonb_array_elements(coalesce(new.pricing_options, '[]'::jsonb) || jsonb_build_array(next_primary || '{"id": ""}'::jsonb)) next
      on next.value->>'id' = prev.value->>'id'
    where prev.value->>'payment_type' = 'recurring' and next.value->>'payment_type' = 'recurring'
      and (prev.value->>'price')::numeric <> (next.value->>'price')::numeric
  ), latest_purchases as (
    select distinct on (p.buyer_profile_id)
      p.id, p.buyer_profile_id, p.amount, p.access_expires_at, p.pricing_payment_type,
      coalesce(p.pricing_option_id, old_primary_id) as option_id
    from public.simple_purchases p
    where p.product_id = new.id and p.status = 'completed'
      and p.buyer_profile_id is not null and not coalesce(p.is_trial, false)
    order by p.buyer_profile_id, p.created_at desc, p.id
  ), active_subscriptions as (
    update public.subscriptions s
    set next_price = price_option.price
    from changed_options price_option
    where s.product_id = new.id and s.status = 'active' and s.current_period_end > now()
      and price_option.option_id = coalesce((
        select p.option_id from latest_purchases p where p.buyer_profile_id = s.buyer_profile_id
      ), old_primary_id)
    returning s.buyer_profile_id, s.next_price as price
  ), active_purchases as (
    update public.simple_purchases p
    set renewal_price = price_option.price
    from latest_purchases latest join changed_options price_option on price_option.option_id = latest.option_id
    where p.id = latest.id and latest.amount > 0
      and latest.pricing_payment_type is distinct from 'one_time'
      and (latest.access_expires_at is null or latest.access_expires_at > now())
      and not exists (
        select 1 from public.subscriptions s
        where s.product_id = new.id and s.buyer_profile_id = latest.buyer_profile_id
      )
    returning p.buyer_profile_id, p.renewal_price as price
  )
  insert into public.subscription_price_notifications (buyer_profile_id, product_id, product_title, price)
  select buyer_profile_id, new.id, new.title, price from (
    select buyer_profile_id, price from active_subscriptions
    union select buyer_profile_id, price from active_purchases
  ) buyers;
  return new;
end;
$$;
revoke all on function public.apply_renewal_price_change() from public, anon, authenticated;
grant execute on function public.apply_renewal_price_change() to service_role;

create trigger product_renewal_price_change
before update on public.products
for each row when (new.reprice_renewals)
execute function public.apply_renewal_price_change();
