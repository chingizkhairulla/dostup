-- «Написать» on a storefront no longer sends «Здравствуйте!» by itself: the greeting waits in the
-- buyer's input. The function only makes sure the chat exists; p_request is kept for old callers.
create or replace function public.contact_storefront_seller(p_handle text, p_buyer uuid, p_request uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  seller_account uuid;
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
  return seller_account;
end;
$$;
revoke all on function public.contact_storefront_seller(text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.contact_storefront_seller(text, uuid, uuid) to service_role;
