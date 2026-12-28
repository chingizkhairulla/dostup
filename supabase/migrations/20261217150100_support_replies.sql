-- Серия сообщений до ответа получает одно приветствие через 25 секунд.
ALTER TABLE public.support_threads ADD COLUMN IF NOT EXISTS auto_reply_at timestamptz;
CREATE INDEX IF NOT EXISTS support_replies_due ON public.support_threads(auto_reply_at)
  WHERE auto_reply_at IS NOT NULL;

CREATE OR REPLACE FUNCTION public.post_support_message(
  p_thread uuid, p_sender text, p_text text, p_files jsonb, p_preview text
) RETURNS void LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE sent_at timestamptz;
BEGIN
  PERFORM 1 FROM public.support_threads WHERE id = p_thread FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Thread not found'; END IF;
  sent_at := clock_timestamp();
  INSERT INTO public.support_messages(thread_id, sender, text, attachments, created_at)
    VALUES (p_thread, p_sender, p_text, p_files, sent_at);
  UPDATE public.support_threads SET
    last_message_at = sent_at, last_message_preview = left(p_preview, 200),
    unread_for_user = unread_for_user + (p_sender = 'moderator')::int,
    unread_for_moderator = unread_for_moderator + (p_sender = 'user')::int,
    -- Если модератор уже ответил, отложенное приветствие отменяется.
    auto_reply_at = CASE WHEN p_sender = 'user'
      THEN coalesce(auto_reply_at, sent_at + interval '25 seconds') END
  WHERE id = p_thread;
END $$;

CREATE OR REPLACE FUNCTION public.deliver_support_replies(p_thread uuid DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  tid uuid;
  delivered integer := 0;
  reply constant text := 'Здравствуйте! Вижу ваше сообщение. Я вернусь к вам, как только освобожусь';
  sent_at timestamptz;
BEGIN
  FOR tid IN SELECT id FROM public.support_threads
    WHERE auto_reply_at <= statement_timestamp() AND (p_thread IS NULL OR id = p_thread)
    ORDER BY auto_reply_at LIMIT 100 FOR UPDATE SKIP LOCKED
  LOOP
    sent_at := clock_timestamp();
    -- Отметка для пользователя не сбрасывает очередь модератора.
    UPDATE public.support_messages SET read_at = sent_at
      WHERE thread_id = tid AND sender = 'user' AND read_at IS NULL;
    INSERT INTO public.support_messages(thread_id, sender, text, created_at)
      VALUES (tid, 'moderator', reply, sent_at);
    UPDATE public.support_threads SET auto_reply_at = NULL, last_message_at = sent_at,
      last_message_preview = reply, unread_for_user = unread_for_user + 1
      WHERE id = tid;
    delivered := delivered + 1;
  END LOOP;
  RETURN delivered;
END $$;

REVOKE ALL ON FUNCTION public.post_support_message(uuid,text,text,jsonb,text),
  public.deliver_support_replies(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.post_support_message(uuid,text,text,jsonb,text),
  public.deliver_support_replies(uuid) TO service_role;

-- Резервная обработка на случай перезапуска Edge Function.
DO $$
BEGIN
  IF EXISTS(SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('support-replies-retry', '* * * * *', 'SELECT public.deliver_support_replies()');
  END IF;
END $$;
