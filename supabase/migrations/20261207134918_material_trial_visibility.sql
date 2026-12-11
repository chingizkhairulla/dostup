alter table public.materials
  add column show_on_trial boolean not null default false;

-- Material access is resolved by the Edge Functions using the app session.
drop policy if exists "Anyone can manage materials" on public.materials;
drop policy if exists "Allow public read from materials" on storage.objects;
update storage.buckets set public = false where id = 'materials';
