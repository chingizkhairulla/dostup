-- Ссылка на вступление в группу: продавец прикрепляет её к продукту (products.telegram_link), и
-- после настоящей покупки покупателю в личный чат приходит сообщение со ссылкой.
-- На пробном доступе ссылка не отправляется. Одно сообщение на покупателя и продукт, поэтому
-- продления и повторно открытый доступ второго сообщения не создают.
-- Новых таблиц нет: только колонка, функция и триггер, существующие строки не меняются.

ALTER TABLE public.simple_purchases
  ADD COLUMN IF NOT EXISTS group_link_sent_at timestamptz;

CREATE OR REPLACE FUNCTION public.send_purchase_group_link()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_creator_account_id uuid;
  v_link text;
  v_language text;
  v_text text;
  v_thread_id uuid;
BEGIN
  -- The "already sent" mark is kept whatever the client writes.
  IF TG_OP = 'UPDATE' AND OLD.group_link_sent_at IS NOT NULL THEN
    NEW.group_link_sent_at := OLD.group_link_sent_at;
    RETURN NEW;
  END IF;

  IF NEW.status IS DISTINCT FROM 'completed'
     OR COALESCE(NEW.is_trial, false)
     OR NEW.group_link_sent_at IS NOT NULL
     OR NEW.buyer_profile_id IS NULL THEN
    RETURN NEW;
  END IF;

  -- Only a purchase that has just become a paid one, as for the auto message: access reopened to
  -- an earlier buyer and other changes of a completed purchase send nothing.
  IF TG_OP = 'UPDATE'
     AND NOT COALESCE(OLD.is_trial, false)
     AND (OLD.confirmed_at IS NOT NULL OR OLD.status = 'completed') THEN
    RETURN NEW;
  END IF;

  SELECT p.creator_account_id, btrim(COALESCE(p.telegram_link, ''))
  INTO v_creator_account_id, v_link
  FROM public.products p
  WHERE p.id = NEW.product_id;

  IF v_creator_account_id IS NULL OR v_link !~* '^https?://' THEN
    RETURN NEW;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.simple_purchases sp
    WHERE sp.product_id = NEW.product_id
      AND sp.buyer_profile_id = NEW.buyer_profile_id
      AND sp.id IS DISTINCT FROM NEW.id
      AND sp.group_link_sent_at IS NOT NULL
  ) THEN
    RETURN NEW;
  END IF;

  -- A failed message must never block the purchase itself.
  BEGIN
    -- The language the buyer uses the site in is known from their device; Russian otherwise.
    SELECT t.language INTO v_language
    FROM public.push_tokens t
    WHERE t.user_id = NEW.buyer_profile_id
    ORDER BY t.updated_at DESC NULLS LAST
    LIMIT 1;

    v_text := CASE v_language
      WHEN 'kk' THEN 'Бұл біздің топқа қосылу сілтемесі: '
      WHEN 'en' THEN 'Here is the link to join our group: '
      ELSE 'Это ссылка на вступление в нашу группу: '
    END || v_link;
    -- The seller's auto message sent with this same purchase has already said hello.
    IF NEW.welcome_message_sent_at IS DISTINCT FROM now() THEN
      v_text := CASE v_language
        WHEN 'kk' THEN 'Сәлеметсіз бе, сатып алғаныңыз үшін рахмет! '
        WHEN 'en' THEN 'Hello, thank you for your purchase! '
        ELSE 'Здравствуйте, спасибо за покупку! '
      END || v_text;
    END IF;

    INSERT INTO public.direct_threads (creator_account_id, buyer_profile_id)
    VALUES (v_creator_account_id, NEW.buyer_profile_id)
    ON CONFLICT ON CONSTRAINT direct_threads_pair_key DO NOTHING;

    SELECT t.id INTO v_thread_id
    FROM public.direct_threads t
    WHERE t.creator_account_id = v_creator_account_id
      AND t.buyer_profile_id = NEW.buyer_profile_id;

    -- clock_timestamp(): after the auto message, which has the time of the transaction.
    INSERT INTO public.direct_messages (thread_id, sender, text, created_at)
    VALUES (v_thread_id, 'creator', v_text, clock_timestamp());

    UPDATE public.direct_threads
    SET last_message_at = clock_timestamp(),
        last_message_preview = left(v_text, 200),
        unread_for_buyer = unread_for_buyer + 1
    WHERE id = v_thread_id;

    NEW.group_link_sent_at := now();
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'group link for purchase % not sent: %', NEW.id, SQLERRM;
  END;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.send_purchase_group_link() FROM PUBLIC, anon, authenticated;

-- Triggers fire in name order: after send_purchase_welcome_message_trg, so the auto message is first.
DROP TRIGGER IF EXISTS send_purchase_welcome_then_group_link_trg ON public.simple_purchases;
CREATE TRIGGER send_purchase_welcome_then_group_link_trg
  BEFORE INSERT OR UPDATE ON public.simple_purchases
  FOR EACH ROW EXECUTE FUNCTION public.send_purchase_group_link();
