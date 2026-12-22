drop policy if exists "Allow authenticated uploads to materials" on storage.objects;
drop policy if exists "Allow delete from materials" on storage.objects;
drop policy if exists "Block direct read materials" on storage.objects;
drop policy if exists "Block direct insert materials" on storage.objects;
drop policy if exists "Block direct update materials" on storage.objects;
drop policy if exists "Block direct delete materials" on storage.objects;

revoke all on public.products_catalog from public, anon, authenticated;
revoke all on public.app_settings from public, anon, authenticated;
revoke all on public.teacher_google_tokens from public, anon, authenticated;

drop policy if exists "Buyers can view their own product_trials" on public.product_trials;
revoke all on public.product_trials from public, anon, authenticated;

drop policy if exists simple_purchases_select_policy on public.simple_purchases;
revoke all on public.simple_purchases from public, anon, authenticated;

drop policy if exists "Allow public to insert product reports" on public.product_reports;
revoke all on public.product_reports from public, anon, authenticated;

drop policy if exists "Anyone can insert topics" on public.topics;
drop policy if exists "Anyone can suggest topics" on public.topics;
create policy "Anyone can suggest topics" on public.topics
  for insert to anon, authenticated
  with check (status = 'pending');
revoke delete, truncate, references, trigger on public.topics from public, anon, authenticated;

revoke all on function public.call_edge_function(text, jsonb) from public, anon, authenticated;
grant execute on function public.call_edge_function(text, jsonb) to service_role;

do $$
begin
  if to_regclass('public.slot_groups') is not null then
    revoke all on public.slot_groups from public, anon, authenticated;
  end if;
  if to_regprocedure('public.cleanup_expired_payment_receipts()') is not null then
    revoke all on function public.cleanup_expired_payment_receipts() from public, anon, authenticated;
  end if;
end;
$$;
