-- Accept the report reasons sent by the published storefront alongside the moderation form.
CREATE OR REPLACE FUNCTION moderation.prepare_report() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE c public.creator_accounts; p public.products;
BEGIN
  IF NEW.reason NOT IN (
    'Продукт не соответствует описанию', 'Неприемлемый контент', 'Выдаёт себя за другого человека', 'Другое',
    'Мошенничество или обман', 'Нарушение авторских прав', 'Несоответствие описанию / некачественный контент',
    'Запрещенный или оскорбительный материал', 'Спам или ввод в заблуждение', 'Другая причина'
  ) THEN
    RAISE EXCEPTION 'Выберите причину жалобы';
  END IF;
  NEW.description := nullif(trim(NEW.description),'');
  IF NEW.reason = 'Другое' AND NEW.description IS NULL THEN RAISE EXCEPTION 'Для причины «Другое» заполните комментарий'; END IF;
  IF length(NEW.description) > 4000 THEN RAISE EXCEPTION 'Комментарий слишком длинный'; END IF;
  IF NEW.target_type = 'product' THEN
    SELECT * INTO p FROM public.products WHERE id = NEW.product_id;
    IF NOT FOUND OR p.creator_account_id IS NULL THEN RAISE EXCEPTION 'Продукт не найден'; END IF;
    NEW.creator_account_id := p.creator_account_id;
    NEW.product_title := p.title;
    NEW.original_product_id := p.id;
  END IF;
  SELECT * INTO c FROM public.creator_accounts WHERE id = NEW.creator_account_id FOR UPDATE;
  IF NOT FOUND OR c.is_blocked THEN RAISE EXCEPTION 'Продавец недоступен'; END IF;
  IF NEW.reporter_profile_id IS NULL THEN RAISE EXCEPTION 'Необходима авторизация'; END IF;
  IF NEW.reporter_profile_id = c.profile_id OR EXISTS(SELECT 1 FROM public.profiles pr WHERE pr.id = NEW.reporter_profile_id AND pr.auth_user_id = c.auth_user_id) THEN
    RAISE EXCEPTION 'Нельзя пожаловаться на свой профиль';
  END IF;
  IF EXISTS(SELECT 1 FROM public.product_reports r WHERE r.creator_account_id = c.id
      AND r.reporter_profile_id = NEW.reporter_profile_id AND r.target_type = NEW.target_type
      AND r.product_id IS NOT DISTINCT FROM NEW.product_id AND r.status IN ('pending','correction_requested')) THEN
    RAISE EXCEPTION 'Ваша жалоба уже находится на проверке';
  END IF;
  NEW.status := 'pending'; NEW.seller_name := c.display_name;
  RETURN NEW;
END $$;
