-- Auto welcome message: a seller turns it on per product (editor → «Оплата»), and every new
-- buyer of that product gets the text in their personal chat with the seller.
--
-- Sent from the database, so every way a purchase first becomes `completed` is covered: the
-- seller's approval, a moderator, an auto-verified receipt, access granted by the seller.
-- No new tables: direct_threads / direct_messages keep their service-role-only GRANT + RLS.
--
-- This migration only adds columns, a function and a trigger: it rewrites no existing row.
-- (An earlier draft back-filled existing purchases with one UPDATE; on a database with the
-- moderation guards a restricted seller's purchases cannot be updated, and the whole
-- migration was rejected. Old buyers are told apart by confirmed_at instead, see below.)

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS welcome_message_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS welcome_message_text text;

-- When the welcome message went out for this purchase. Set once, never cleared: one message
-- per purchase, however many times access is revoked and reopened.
ALTER TABLE public.simple_purchases
  ADD COLUMN IF NOT EXISTS welcome_message_sent_at timestamptz;

CREATE OR REPLACE FUNCTION public.send_purchase_welcome_message()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_creator_account_id uuid;
  v_enabled boolean;
  v_text text;
  v_thread_id uuid;
BEGIN
  -- simple_purchases is writable by clients, so the "already sent" mark cannot be trusted from
  -- NEW: once set it stays set, and a cleared value is put back.
  IF TG_OP = 'UPDATE' AND OLD.welcome_message_sent_at IS NOT NULL THEN
    NEW.welcome_message_sent_at := OLD.welcome_message_sent_at;
    RETURN NEW;
  END IF;

  IF NEW.status IS DISTINCT FROM 'completed'
     OR COALESCE(NEW.is_trial, false)
     OR NEW.welcome_message_sent_at IS NOT NULL
     OR NEW.buyer_profile_id IS NULL THEN
    RETURN NEW;
  END IF;

  -- Only a purchase that just became a real one for the first time: a new row, a purchase
  -- completed for the first time (confirmed_at is set on the first completion and kept), or a
  -- trial turned into a purchase. Access reopened to an earlier buyer, including buyers from
  -- before this feature, and rewrites of a completed purchase send nothing.
  IF TG_OP = 'UPDATE'
     AND NOT (COALESCE(OLD.is_trial, false) AND NOT COALESCE(NEW.is_trial, false))
     AND (OLD.confirmed_at IS NOT NULL
          OR (OLD.status = 'completed' AND NOT COALESCE(OLD.is_trial, false))) THEN
    RETURN NEW;
  END IF;

  SELECT p.creator_account_id, p.welcome_message_enabled, btrim(COALESCE(p.welcome_message_text, ''))
  INTO v_creator_account_id, v_enabled, v_text
  FROM public.products p
  WHERE p.id = NEW.product_id;

  IF v_creator_account_id IS NULL OR NOT COALESCE(v_enabled, false) OR v_text = '' THEN
    RETURN NEW;
  END IF;

  -- A failed message must never block the purchase itself.
  BEGIN
    INSERT INTO public.direct_threads (creator_account_id, buyer_profile_id)
    VALUES (v_creator_account_id, NEW.buyer_profile_id)
    ON CONFLICT ON CONSTRAINT direct_threads_pair_key DO NOTHING;

    SELECT t.id INTO v_thread_id
    FROM public.direct_threads t
    WHERE t.creator_account_id = v_creator_account_id
      AND t.buyer_profile_id = NEW.buyer_profile_id;

    INSERT INTO public.direct_messages (thread_id, sender, text)
    VALUES (v_thread_id, 'creator', v_text);

    UPDATE public.direct_threads
    SET last_message_at = now(),
        last_message_preview = left(v_text, 200),
        unread_for_buyer = unread_for_buyer + 1
    WHERE id = v_thread_id;

    NEW.welcome_message_sent_at := now();
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'welcome message for purchase % not sent: %', NEW.id, SQLERRM;
  END;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.send_purchase_welcome_message() FROM PUBLIC, anon, authenticated;

-- BEFORE, so the "sent" mark lands on the same row write. Named to run after
-- prevent_simple_purchase_fraud_trg (triggers fire in name order), which rejects a client
-- trying to complete a purchase itself.
DROP TRIGGER IF EXISTS send_purchase_welcome_message_trg ON public.simple_purchases;
CREATE TRIGGER send_purchase_welcome_message_trg
  BEFORE INSERT OR UPDATE ON public.simple_purchases
  FOR EACH ROW EXECUTE FUNCTION public.send_purchase_welcome_message();
