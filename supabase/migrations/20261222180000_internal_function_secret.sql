insert into public.app_settings (key, value)
values ('internal_secret', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
on conflict (key) do nothing;

create or replace function public.call_edge_function(_name text, _payload jsonb)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  base_url text;
  anon_key text;
  internal_secret text;
begin
  select value into base_url from app_settings where key = 'functions_base_url';
  select value into anon_key from app_settings where key = 'supabase_anon_key';
  select value into internal_secret from app_settings where key = 'internal_secret';

  if base_url is null or anon_key is null or internal_secret is null then
    raise warning 'call_edge_function: functions_base_url, supabase_anon_key или internal_secret не заданы';
    return;
  end if;

  perform net.http_post(
    url := base_url || '/' || _name,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', anon_key,
      'Authorization', 'Bearer ' || anon_key,
      'x-internal-secret', internal_secret
    ),
    body := _payload,
    timeout_milliseconds := 30000
  );
end;
$$;

revoke all on function public.call_edge_function(text, jsonb) from public, anon, authenticated;
grant execute on function public.call_edge_function(text, jsonb) to service_role;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'send-reminders') then
    perform cron.unschedule('send-reminders');
    perform cron.schedule(
      'send-reminders',
      '* * * * *',
      $job$select public.call_edge_function('send-reminders', '{}'::jsonb)$job$
    );
  end if;
end;
$$;
