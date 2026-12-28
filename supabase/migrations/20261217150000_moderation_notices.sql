CREATE OR REPLACE FUNCTION moderation.prepare_report() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE c public.creator_accounts; p public.products;
BEGIN
  IF NEW.reason NOT IN (
    'Продукт не соответствует описанию', 'Неприемлемый контент', 'Выдаёт себя за другого человека', 'Другое', 'Другая',
    'Мошенничество или обман', 'Нарушение авторских прав', 'Несоответствие описанию / некачественный контент',
    'Запрещенный или оскорбительный материал', 'Спам или ввод в заблуждение', 'Другая причина'
  ) THEN
    RAISE EXCEPTION 'Выберите причину жалобы';
  END IF;
  NEW.description := nullif(trim(NEW.description),'');
  IF NEW.reason IN ('Другая','Другое','Другая причина') AND coalesce(NEW.description,'') !~ '[^[:space:]]' THEN RAISE EXCEPTION 'Для причины «Другая» заполните комментарий'; END IF;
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

CREATE OR REPLACE FUNCTION moderation.restrict_report() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  INSERT INTO moderation.product_state(product_id,creator_account_id,is_published,is_paused,paused_message)
    SELECT id, creator_account_id, is_published, is_paused, paused_message FROM public.products WHERE creator_account_id = NEW.creator_account_id
    ON CONFLICT(product_id) DO NOTHING;
  UPDATE public.creator_accounts SET moderation_restricted = true WHERE id = NEW.creator_account_id;
  UPDATE public.products SET is_published = false, is_paused = true, paused_message = 'Продажи приостановлены на время проверки.' WHERE creator_account_id = NEW.creator_account_id;
  PERFORM moderation.notify(NEW.creator_account_id,NEW.id,'received',
    'На ваш профиль поступила жалоба: «' || NEW.reason || '». На время проверки к профилю применены временные ограничения. Если нарушение не подтвердится, ограничения будут сняты и вам придет уведомление. Если нарушение подтвердится, вам придет уведомление о том, что нужно будет устранить его в течение 72 часов. В противном случае аккаунт будет заблокирован.');
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.moderate_report(p_report_id uuid, p_decision text, p_correction text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE r public.product_reports; seller uuid;
BEGIN
  SELECT creator_account_id INTO seller FROM public.product_reports WHERE id = p_report_id;
  IF seller IS NULL THEN RAISE EXCEPTION 'Продавец удалён; жалоба сохранена в истории'; END IF;
  PERFORM 1 FROM public.creator_accounts WHERE id = seller FOR UPDATE;
  SELECT * INTO STRICT r FROM public.product_reports WHERE id = p_report_id FOR UPDATE;
  IF r.status NOT IN ('pending','correction_requested') THEN RAISE EXCEPTION 'По этой жалобе уже принято решение'; END IF;
  IF p_decision = 'correction_requested' THEN
    IF r.status <> 'pending' THEN RAISE EXCEPTION 'Исправление уже запрошено'; END IF;
    IF nullif(trim(p_correction),'') IS NULL OR length(p_correction) > 4000 THEN RAISE EXCEPTION 'Опишите необходимые исправления (до 4000 символов)'; END IF;
    UPDATE public.product_reports SET status = p_decision, correction_text = trim(p_correction), correction_requested_at = now(),
      correction_deadline = now() + interval '72 hours', reviewed_by = 'moderator' WHERE id = r.id;
    PERFORM moderation.notify(seller,r.id,'correction_requested','Обнаружены нарушения. Пожалуйста исправьте их в течении 3 суток' || E'\n' || trim(p_correction) || E'\nСрок: ' || to_char(now() + interval '72 hours','DD.MM.YYYY HH24:MI TZ') || '. После исправления напишите в техподдержку.');
  ELSIF p_decision = 'dismissed' THEN
    UPDATE public.product_reports SET status = p_decision,reviewed_at = now(),reviewed_by = 'moderator' WHERE id = r.id;
    IF NOT EXISTS(SELECT 1 FROM public.product_reports WHERE creator_account_id = seller AND status IN ('pending','correction_requested'))
      AND NOT EXISTS(SELECT 1 FROM public.creator_accounts WHERE id = seller AND is_blocked) THEN
      UPDATE public.creator_accounts SET moderation_restricted = false WHERE id = seller;
      UPDATE public.products p SET is_published = s.is_published,is_paused = s.is_paused, paused_message = s.paused_message
        FROM moderation.product_state s WHERE p.id = s.product_id AND s.creator_account_id = seller;
      DELETE FROM moderation.product_state WHERE creator_account_id = seller;
      PERFORM moderation.notify(seller,r.id,'dismissed','Вы прошли проверку. Нарушений не обнаружено. Ограничения сняты');
    ELSE
      PERFORM moderation.notify(seller,r.id,'dismissed','Жалоба отклонена. Ограничения сохраняются по другим открытым жалобам или блокировке аккаунта.');
    END IF;
  ELSIF p_decision = 'blocked' THEN
    PERFORM moderation.ban_seller(seller);
    UPDATE public.product_reports SET status = 'blocked',reviewed_at = now(),reviewed_by = 'moderator'
      WHERE creator_account_id IN (SELECT id FROM public.creator_accounts WHERE is_blocked AND (id = seller OR auth_user_id = (SELECT auth_user_id FROM public.creator_accounts WHERE id = seller)))
      AND status IN ('pending','correction_requested');
    PERFORM moderation.notify(seller,r.id,'blocked','Аккаунт заблокирован по результатам проверки жалобы.');
  ELSE RAISE EXCEPTION 'Недопустимое решение'; END IF;
END $$;
