-- Push продавцу приходит только на его устройства: токен продавца привязан к его аккаунту.
alter table public.push_tokens
  add column if not exists creator_account_id uuid references public.creator_accounts(id) on delete cascade;
create index if not exists idx_push_tokens_creator_account on public.push_tokens (creator_account_id);

-- Старые токены продавцов ни к кому не привязаны (push «продавцу» уходил всем продавцам).
-- Приложение само запишет устройство заново с аккаунтом продавца при следующем открытии.
delete from public.push_tokens where user_role = 'creator' and creator_account_id is null;

-- Токены пишет только сервер.
drop policy if exists "Allow insert push_tokens" on public.push_tokens;
