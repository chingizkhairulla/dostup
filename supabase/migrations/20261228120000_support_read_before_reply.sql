-- Сообщение в поддержку становится «прочитано» за 10 секунд до автоответа, а не вместе с ним.
CREATE OR REPLACE FUNCTION public.post_support_message(
  p_thread uuid, p_sender text, p_text text, p_files jsonb, p_preview text
) RETURNS void LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  sent_at timestamptz;
  reply_at timestamptz;
BEGIN
  SELECT auto_reply_at INTO reply_at FROM public.support_threads WHERE id = p_thread FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Thread not found'; END IF;
  sent_at := clock_timestamp();
  INSERT INTO public.support_messages(thread_id, sender, text, attachments, created_at, read_at)
    VALUES (p_thread, p_sender, p_text, p_files, sent_at,
      -- Серия уже прочитана и ждёт автоответ: новое сообщение прочитано сразу.
      CASE WHEN p_sender = 'user' AND reply_at <= sent_at + interval '10 seconds' THEN sent_at END);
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
  thread record;
  delivered integer := 0;
  reply constant text := 'Здравствуйте! Вижу ваше сообщение. Я вернусь к вам, как только освобожусь';
  sent_at timestamptz;
BEGIN
  FOR thread IN SELECT id, auto_reply_at FROM public.support_threads
    WHERE auto_reply_at <= statement_timestamp() + interval '10 seconds'
      AND (p_thread IS NULL OR id = p_thread)
    ORDER BY auto_reply_at LIMIT 100 FOR UPDATE SKIP LOCKED
  LOOP
    sent_at := clock_timestamp();
    -- Отметка для пользователя не сбрасывает очередь модератора.
    UPDATE public.support_messages SET read_at = sent_at
      WHERE thread_id = thread.id AND sender = 'user' AND read_at IS NULL;
    CONTINUE WHEN thread.auto_reply_at > statement_timestamp();

    INSERT INTO public.support_messages(thread_id, sender, text, created_at)
      VALUES (thread.id, 'moderator', reply, sent_at);
    UPDATE public.support_threads SET auto_reply_at = NULL, last_message_at = sent_at,
      last_message_preview = reply, unread_for_user = unread_for_user + 1
      WHERE id = thread.id;
    delivered := delivered + 1;
  END LOOP;
  RETURN delivered;
END $$;
