-- Старые уведомления созданы до появления params, поэтому всегда показывались по-русски.
-- Достаём название продукта, имя и число из сохранённого русского текста, чтобы приложение
-- собрало текст на языке человека. Если текст не распознан, строка остаётся как есть.
WITH parsed AS (
  SELECT
    n.id,
    n.kind,
    COALESCE(
      CASE n.kind
        WHEN 'payment_allowed' THEN substring(n.title FROM '^Вам открыли оплату на (.*)$')
        WHEN 'seat_opened' THEN substring(n.body FROM '^Теперь вы можете оплатить (.*) в разделе "Покупки"$')
        WHEN 'seats_auto_opened' THEN NULL
        WHEN 'seats_free' THEN NULL
        ELSE NULLIF(n.body, '')
      END,
      (SELECT p.title FROM public.products p WHERE p.id = n.product_id),
      ''
    ) AS product,
    substring(n.title FROM '^(.*) вышел из листа ожидания$') AS name,
    COALESCE(
      substring(n.body FROM '^Оплата автоматически открыта (\d+) покупателям'),
      substring(n.body FROM '^Вы можете разрешить оплату (\d+) людям')
    )::int AS count
  FROM public.app_notifications n
  WHERE n.params = '{}'::jsonb
    AND n.kind IN ('payment_allowed', 'waitlist_removed', 'waitlist_left', 'seat_opened',
                   'seats_auto_opened', 'seats_free', 'trial_ended', 'trial_ending')
)
UPDATE public.app_notifications n
SET params = jsonb_strip_nulls(jsonb_build_object('product', x.product, 'name', x.name, 'count', x.count))
FROM parsed x
WHERE n.id = x.id
  AND (x.kind <> 'waitlist_left' OR x.name IS NOT NULL)
  AND (x.kind NOT IN ('seats_auto_opened', 'seats_free') OR x.count IS NOT NULL)
  AND (x.kind NOT IN ('payment_allowed', 'seat_opened') OR x.product <> '');
