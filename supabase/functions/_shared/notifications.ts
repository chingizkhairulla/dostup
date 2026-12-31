import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { getServiceKey } from './keys.ts'
import { type Language, type LocalizedPush, toLanguage } from './pushText.ts'

export type NotificationKind =
  | 'payment_allowed'
  | 'access_opened'
  | 'waitlist_removed'
  | 'seat_opened'
  | 'trial_ending'
  | 'trial_ended'
  | 'payment_soon'
  | 'booking_tomorrow'
  | 'booking_in_2h'
  | 'booking_rescheduled'
  | 'channel_message'
  | 'pending_purchase'
  | 'waitlist_left'
  | 'seats_free'
  | 'seats_auto_opened'
  | 'booking_created'
  | 'booking_cancelled'
  | 'new_message'
  | 'material_unlocked'
  | 'moderator_report'
  | 'moderator_topic'
  | 'moderator_support'

export type NotificationRecipient =
  | { buyerProfileId: string }
  | { creatorAccountId: string }
  | { teacherUserId: string }
  | { moderator: true }

export type NotificationParams = {
  product?: string | null
  name?: string | null
  nickname?: string | null
  preview?: string | null
  isSupport?: boolean
  count?: number
  date?: string | null
  time?: string | null
  oldDate?: string | null
  oldTime?: string | null
  newDate?: string | null
  newTime?: string | null
  reason?: string | null
  bookingId?: string | null
  cancellationId?: string | null
  rescheduleId?: string | null
  purchaseId?: string | null
  threadId?: string | null
  ends_at?: string | null
  title?: string | null
}

export type NotificationChannel = 'in_app' | 'push' | 'telegram'

export type SendNotificationInput = {
  kind: NotificationKind
  productId?: string | null
  params?: NotificationParams
  url?: string
  eventKey?: string | null
  /** Defaults to ['in_app', 'push'] (moderators use ['push'] only). Telegram can be added here later. */
  channels?: NotificationChannel[]
  /** Override title/body only for moderator system alerts not in the 20 standard kinds. */
  customTitle?: string
  customBody?: string
  data?: Record<string, string>
}

export type SendNotificationResult = {
  ok: boolean
  duplicate?: boolean
  inApp: boolean
  pushSent: boolean
  telegramSent: boolean
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** True for empty values, UUIDs, or internal session/prefix codes that must never be displayed as names. */
export function isTechnicalName(raw: string | null | undefined): boolean {
  const s = (raw ?? '').trim()
  if (!s) return true
  if (s === '—' || s === '-') return true
  if (UUID_RE.test(s)) return true
  if (/^(buyer|creator|onboarding|teacher|user|profile):/i.test(s)) return true
  return false
}

/** Pick the safest human-readable person name: display name first, then nickname, never a technical code. */
export function pickPersonName(name?: string | null, nickname?: string | null): string {
  const cleanName = (name ?? '').trim()
  if (!isTechnicalName(cleanName)) return cleanName
  const cleanNick = (nickname ?? '').trim()
  if (!isTechnicalName(cleanNick)) return cleanNick
  return ''
}

const MONTHS: Record<Language, string[]> = {
  ru: ['янв.', 'февр.', 'мар.', 'апр.', 'мая', 'июн.', 'июл.', 'авг.', 'сент.', 'окт.', 'нояб.', 'дек.'],
  kk: ['қаң.', 'ақп.', 'нау.', 'сәу.', 'мам.', 'мау.', 'шіл.', 'там.', 'қыр.', 'қаз.', 'қар.', 'жел.'],
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
}

const WEEKDAYS: Record<Language, string[]> = {
  ru: ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'],
  kk: ['Жс', 'Дс', 'Сс', 'Ср', 'Бс', 'Жм', 'Сб'],
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
}

export function formatSlotDate(date: string | null | undefined, lang: Language): string {
  if (!date) return ''
  const raw = String(date).slice(0, 10)
  const d = new Date(`${raw}T00:00:00Z`)
  if (Number.isNaN(d.getTime())) return raw
  const day = d.getUTCDate()
  const month = MONTHS[lang][d.getUTCMonth()]
  const weekday = WEEKDAYS[lang][d.getUTCDay()]
  if (lang === 'en') return `${month} ${day}, ${weekday}`
  return `${day} ${month}, ${weekday}`
}

export function formatSlotTime(time: string | null | undefined): string {
  if (!time) return ''
  return String(time).slice(0, 5)
}

function truncatePreview(text: string | null | undefined, max = 120): string {
  const clean = (text ?? '').replace(/\s+/g, ' ').trim()
  if (!clean) return ''
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean
}

const TITLES: Record<Exclude<NotificationKind, 'moderator_report' | 'moderator_topic' | 'moderator_support'>, Record<Language, string>> = {
  payment_allowed: {
    ru: 'Вам открыли оплату',
    kk: 'Сізге төлем ашылды',
    en: 'Payment is open for you',
  },
  access_opened: {
    ru: 'Доступ открыт',
    kk: 'Қолжетімділік ашылды',
    en: 'Access opened',
  },
  waitlist_removed: {
    ru: 'Вас убрали из листа ожидания',
    kk: 'Сізді күту тізімінен алып тастады',
    en: 'You were removed from the waiting list',
  },
  seat_opened: {
    ru: 'Место освободилось',
    kk: 'Орын босады',
    en: 'A seat opened up',
  },
  trial_ending: {
    ru: 'Пробный доступ закончится завтра',
    kk: 'Сынақ қолжетімділігі ертең аяқталады',
    en: 'Trial access ends tomorrow',
  },
  trial_ended: {
    ru: 'Пробный доступ окончен',
    kk: 'Сынақ қолжетімділігі аяқталды',
    en: 'Trial access ended',
  },
  payment_soon: {
    ru: 'Скоро оплата',
    kk: 'Жақында төлем',
    en: 'Payment due soon',
  },
  booking_tomorrow: {
    ru: 'Запись завтра',
    kk: 'Ертең жазылу',
    en: 'Booking tomorrow',
  },
  booking_in_2h: {
    ru: 'Запись через 2 часа',
    kk: '2 сағаттан кейін жазылу',
    en: 'Booking in 2 hours',
  },
  booking_rescheduled: {
    ru: 'Запись перенесена',
    kk: 'Жазылу ауыстырылды',
    en: 'Booking rescheduled',
  },
  channel_message: {
    ru: 'Новое сообщение в канале',
    kk: 'Арнада жаңа хабарлама',
    en: 'New channel message',
  },
  pending_purchase: {
    ru: 'Новый покупатель ждёт доступ',
    kk: 'Жаңа сатып алушы қолжетімділікті күтуде',
    en: 'New buyer waiting for access',
  },
  waitlist_left: {
    ru: 'Вышел из листа ожидания',
    kk: 'Күту тізімінен шықты',
    en: 'Left the waiting list',
  },
  seats_free: {
    ru: 'Места освободились',
    kk: 'Орындар босады',
    en: 'Seats opened up',
  },
  seats_auto_opened: {
    ru: 'Места освободились',
    kk: 'Орындар босады',
    en: 'Seats opened up',
  },
  booking_created: {
    ru: 'Новая запись',
    kk: 'Жаңа жазылу',
    en: 'New booking',
  },
  booking_cancelled: {
    ru: 'Запись отменена',
    kk: 'Жазылу тоқтатылды',
    en: 'Booking cancelled',
  },
  new_message: {
    ru: 'Новое сообщение',
    kk: 'Жаңа хабарлама',
    en: 'New message',
  },
  material_unlocked: {
    ru: 'Материал доступен',
    kk: 'Материал қолжетімді',
    en: 'Material available',
  },
}

const SUPPORT_LABEL: Record<Language, string> = {
  ru: 'Поддержка',
  kk: 'Қолдау',
  en: 'Support',
}

const REASON_LABEL: Record<Language, string> = {
  ru: 'Причина',
  kk: 'Себебі',
  en: 'Reason',
}

export function renderNotificationText(
  kind: NotificationKind,
  params: NotificationParams,
  lang: Language,
  customTitle?: string,
  customBody?: string,
): { title: string; body: string } {
  if (kind === 'moderator_report' || kind === 'moderator_topic' || kind === 'moderator_support') {
    return { title: customTitle || 'Dostup', body: customBody || '' }
  }

  const title = customTitle || TITLES[kind][lang]
  const product = (params.product ?? '').trim()
  const person = pickPersonName(params.name, params.nickname)
  const preview = truncatePreview(params.preview)
  const reason = (params.reason ?? '').trim()

  const withPersonProduct = () => [person, product].filter(Boolean).join(' · ')
  const datePart = (d?: string | null, t?: string | null) => {
    const fd = formatSlotDate(d, lang)
    const ft = formatSlotTime(t)
    return [fd, ft].filter(Boolean).join(', ')
  }

  switch (kind) {
    case 'payment_allowed':
    case 'access_opened':
    case 'waitlist_removed':
    case 'seat_opened':
    case 'trial_ending':
    case 'trial_ended':
    case 'payment_soon':
    case 'seats_free':
    case 'seats_auto_opened':
      return { title, body: product }

    case 'pending_purchase':
    case 'waitlist_left':
    case 'material_unlocked':
      return { title, body: withPersonProduct() }

    case 'channel_message': {
      const text = [product, preview].filter(Boolean).join(': ')
      return { title, body: text }
    }

    case 'new_message': {
      const sender = params.isSupport ? SUPPORT_LABEL[lang] : person
      const text = [sender, preview].filter(Boolean).join(': ')
      return { title, body: text }
    }

    case 'booking_tomorrow':
    case 'booking_in_2h': {
      const when = datePart(params.date, params.time)
      return { title, body: [product, when].filter(Boolean).join(', ') }
    }

    case 'booking_created': {
      const head = withPersonProduct()
      const when = datePart(params.date, params.time)
      return { title, body: [head, when].filter(Boolean).join(', ') }
    }

    case 'booking_cancelled': {
      const head = withPersonProduct()
      const when = datePart(params.date, params.time)
      const base = [head, when].filter(Boolean).join(', ')
      return { title, body: reason ? `${base}. ${REASON_LABEL[lang]}: ${reason}` : base }
    }

    case 'booking_rescheduled': {
      const head = withPersonProduct()
      const oldD = formatSlotDate(params.oldDate, lang)
      const newD = formatSlotDate(params.newDate, lang)
      const oldT = formatSlotTime(params.oldTime)
      const newT = formatSlotTime(params.newTime)
      const dateStr = oldD && newD ? (oldD === newD ? oldD : `${oldD} → ${newD}`) : newD || oldD
      const timeStr = oldT && newT ? (oldT === newT ? oldT : `${oldT} → ${newT}`) : newT || oldT
      const when = [dateStr, timeStr].filter(Boolean).join(', ')
      return { title, body: [head, when].filter(Boolean).join(', ') }
    }
  }
}

export function buildLocalizedNotification(
  kind: NotificationKind,
  params: NotificationParams,
  customTitle?: string,
  customBody?: string,
): LocalizedPush {
  return {
    ru: renderNotificationText(kind, params, 'ru', customTitle, customBody),
    kk: renderNotificationText(kind, params, 'kk', customTitle, customBody),
    en: renderNotificationText(kind, params, 'en', customTitle, customBody),
  }
}

function defaultUrlFor(to: NotificationRecipient, kind: NotificationKind): string {
  if ('moderator' in to) {
    if (kind === 'moderator_topic') return '/moderator?section=topic_suggestions'
    if (kind === 'moderator_report') return '/moderator?section=reports'
    if (kind === 'moderator_support') return '/moderator?section=support'
    return '/moderator'
  }
  if ('creatorAccountId' in to) {
    if (kind === 'booking_created' || kind === 'booking_cancelled' || kind === 'booking_rescheduled' || kind === 'booking_tomorrow' || kind === 'booking_in_2h') {
      return '/creator?tab=schedule'
    }
    if (kind === 'new_message') return '/creator?tab=announcements'
    return '/creator?tab=users&products=all'
  }
  if ('teacherUserId' in to) {
    if (kind === 'new_message') return '/teacher?tab=support'
    return '/teacher?tab=schedule'
  }
  // buyer
  if (kind === 'booking_created' || kind === 'booking_cancelled' || kind === 'booking_rescheduled' || kind === 'booking_tomorrow' || kind === 'booking_in_2h') {
    return '/dashboard/schedule'
  }
  if (kind === 'channel_message' || kind === 'new_message') return '/dashboard/announcements'
  if (kind === 'material_unlocked') return '/dashboard/materials'
  return '/dashboard'
}

type RecipientInfo = {
  authUserId: string | null
  profileId: string | null
  profileName: string
  profileCount: number
  language: Language | null
}

async function resolveNickname(supabase: SupabaseClient, authUserId: string | null | undefined): Promise<string> {
  if (!authUserId) return ''
  try {
    const { data } = await supabase.from('nicknames').select('nickname').eq('auth_user_id', authUserId).maybeSingle()
    return typeof data?.nickname === 'string' ? data.nickname.trim() : ''
  } catch {
    return ''
  }
}

export async function resolveProfileDisplayName(
  supabase: SupabaseClient,
  profileId: string | null | undefined,
): Promise<{ name: string; nickname: string }> {
  if (!profileId) return { name: '', nickname: '' }
  const { data: profile } = await supabase
    .from('profiles')
    .select('display_name, auth_user_id')
    .eq('id', profileId)
    .maybeSingle()
  const nickname = await resolveNickname(supabase, profile?.auth_user_id as string | null | undefined)
  const name = pickPersonName(profile?.display_name as string | null | undefined, null)
  return { name, nickname }
}

async function resolveRecipientInfo(
  supabase: SupabaseClient,
  to: NotificationRecipient,
): Promise<RecipientInfo> {
  if ('moderator' in to) {
    return { authUserId: null, profileId: null, profileName: '', profileCount: 1, language: null }
  }

  let profileId: string | null = null
  let authUserId: string | null = null
  let fallbackName = ''

  if ('buyerProfileId' in to) {
    profileId = to.buyerProfileId
    const { data: profile } = await supabase
      .from('profiles')
      .select('id, display_name, auth_user_id')
      .eq('id', profileId)
      .maybeSingle()
    authUserId = (profile?.auth_user_id as string | null) ?? null
    fallbackName = (profile?.display_name as string | null) ?? ''
  } else if ('creatorAccountId' in to) {
    const { data: account } = await supabase
      .from('creator_accounts')
      .select('id, profile_id, auth_user_id, display_name, login')
      .eq('id', to.creatorAccountId)
      .maybeSingle()
    profileId = (account?.profile_id as string | null) ?? null
    authUserId = (account?.auth_user_id as string | null) ?? null
    fallbackName = (account?.display_name as string | null) ?? ''
    if (!authUserId && profileId) {
      const { data: profile } = await supabase
        .from('profiles')
        .select('auth_user_id, display_name')
        .eq('id', profileId)
        .maybeSingle()
      authUserId = (profile?.auth_user_id as string | null) ?? null
      if (!fallbackName) fallbackName = (profile?.display_name as string | null) ?? ''
    }
  } else if ('teacherUserId' in to) {
    // Check if this teacher id is actually a profiles.id (new teacher profile mode) or legacy simple_users.id.
    const { data: profile } = await supabase
      .from('profiles')
      .select('id, display_name, auth_user_id')
      .eq('id', to.teacherUserId)
      .maybeSingle()
    if (profile) {
      profileId = profile.id as string
      authUserId = (profile.auth_user_id as string | null) ?? null
      fallbackName = (profile.display_name as string | null) ?? ''
    }
  }

  let profileCount = 1
  let profileName = pickPersonName(fallbackName, null)
  let language: Language | null = null

  if (authUserId) {
    const [{ data: allProfiles }, { data: prefs }] = await Promise.all([
      supabase.from('profiles').select('id, display_name').eq('auth_user_id', authUserId),
      supabase.from('account_preferences').select('language').eq('auth_user_id', authUserId).maybeSingle(),
    ])
    const rows = (allProfiles ?? []) as { id: string; display_name: string | null }[]
    profileCount = rows.length || 1
    if (profileId) {
      const match = rows.find((r) => r.id === profileId)
      if (match?.display_name && !isTechnicalName(match.display_name)) {
        profileName = match.display_name.trim()
      }
    }
    if (!profileName && profileCount >= 2) {
      profileName = await resolveNickname(supabase, authUserId)
    }
    if (prefs?.language) {
      language = toLanguage(prefs.language)
    }
  }

  return { authUserId, profileId, profileName, profileCount, language }
}

function cleanParams(params: NotificationParams): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {}
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue
    out[k] = typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'boolean' ? v : String(v)
  }
  return out
}

/**
 * Future Telegram delivery adapter.
 * When Telegram bot integration is added, resolve the user's linked chat_id here
 * and send the localized message without changing any caller.
 */
async function deliverTelegram(
  _supabase: SupabaseClient,
  _recipient: RecipientInfo,
  _text: { title: string; body: string },
  _url: string,
): Promise<boolean> {
  return false
}

/**
 * Single unified entry point for EVERY platform notification:
 * 1. Saves an in-app bell notification for the target profile (with event_key deduplication).
 * 2. Sends a push notification to ALL signed-in devices of the person across all profiles.
 * 3. Prepared for future Telegram channel delivery via `channels`.
 */
export async function sendNotification(
  supabase: SupabaseClient,
  to: NotificationRecipient,
  input: SendNotificationInput,
): Promise<SendNotificationResult> {
  const isModerator = 'moderator' in to
  const channels = input.channels ?? (isModerator ? ['push'] : ['in_app', 'push'])
  const rawParams = input.params ?? {}

  // Ensure technical codes never leak into stored params.name.
  const sanitizedParams: NotificationParams = { ...rawParams }
  if (sanitizedParams.name && isTechnicalName(sanitizedParams.name)) {
    sanitizedParams.name = null
  }
  if (!sanitizedParams.name && sanitizedParams.nickname && !isTechnicalName(sanitizedParams.nickname)) {
    sanitizedParams.name = sanitizedParams.nickname.trim()
  }

  const localized = buildLocalizedNotification(input.kind, sanitizedParams, input.customTitle, input.customBody)
  const ruText = localized.ru
  const url = input.url || defaultUrlFor(to, input.kind)

  let inApp = false
  let pushSent = false
  let telegramSent = false
  let notificationId = ''

  const recipient = await resolveRecipientInfo(supabase, to)

  // 1. Save in-app notification for the recipient profile ONLY.
  if (!isModerator && channels.includes('in_app')) {
    const row: Record<string, unknown> = {
      buyer_profile_id: 'buyerProfileId' in to ? to.buyerProfileId : null,
      creator_account_id: 'creatorAccountId' in to ? to.creatorAccountId : null,
      teacher_user_id: 'teacherUserId' in to ? to.teacherUserId : null,
      product_id: input.productId ?? null,
      kind: input.kind,
      title: ruText.title,
      body: ruText.body,
      params: cleanParams(sanitizedParams),
      url,
      event_key: input.eventKey ?? null,
    }
    const { data, error } = await supabase
      .from('app_notifications')
      .insert(row)
      .select('id')
      .maybeSingle()

    if (error) {
      if ((error as { code?: string }).code === '23505' && input.eventKey) {
        return { ok: true, duplicate: true, inApp: false, pushSent: false, telegramSent: false }
      }
      console.error('app_notifications insert failed:', error)
    } else {
      inApp = true
      notificationId = (data?.id as string | undefined) ?? ''
    }
  }

  // 2. Push notification to all devices where the person is signed in.
  if (channels.includes('push')) {
    const baseUrl = Deno.env.get('SUPABASE_URL')
    const serviceKey = getServiceKey()
    if (baseUrl && serviceKey) {
      const showProfilePrefix = recipient.profileCount >= 2 && Boolean(recipient.profileName)
      const localizedPush: LocalizedPush = {
        ru: showProfilePrefix
          ? { title: recipient.profileName, body: [localized.ru.title, localized.ru.body].filter(Boolean).join('\n') }
          : localized.ru,
        kk: showProfilePrefix
          ? { title: recipient.profileName, body: [localized.kk.title, localized.kk.body].filter(Boolean).join('\n') }
          : localized.kk,
        en: showProfilePrefix
          ? { title: recipient.profileName, body: [localized.en.title, localized.en.body].filter(Boolean).join('\n') }
          : localized.en,
      }

      const defaultLang = recipient.language ?? 'ru'
      const defaultText = localizedPush[defaultLang]

      const pushBody: Record<string, unknown> = {
        localized: localizedPush,
        title: defaultText.title,
        body: defaultText.body,
        accountLanguage: recipient.language ?? undefined,
        data: {
          ...(input.data ?? {}),
          type: input.kind,
          url,
          profileId: recipient.profileId ?? '',
          notificationId,
          eventKey: input.eventKey ?? '',
          productId: input.productId ?? '',
        },
      }

      if (isModerator) {
        pushBody.targetRole = 'moderator'
      } else if (recipient.authUserId) {
        pushBody.authUserId = recipient.authUserId
        if ('creatorAccountId' in to) pushBody.creatorAccountId = to.creatorAccountId
        if ('buyerProfileId' in to) pushBody.userId = to.buyerProfileId
        if ('teacherUserId' in to) {
          pushBody.userId = to.teacherUserId
          pushBody.targetRole = 'teacher'
        }
      } else if ('creatorAccountId' in to) {
        pushBody.creatorAccountId = to.creatorAccountId
        pushBody.targetRole = 'creator'
      } else if ('teacherUserId' in to) {
        pushBody.userId = to.teacherUserId
        pushBody.targetRole = 'teacher'
      } else if ('buyerProfileId' in to) {
        pushBody.userId = to.buyerProfileId
        pushBody.targetRole = 'student'
      }

      try {
        const res = await fetch(`${baseUrl}/functions/v1/send-push-notification`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${serviceKey}`,
            apikey: serviceKey,
          },
          body: JSON.stringify(pushBody),
        })
        pushSent = res.ok
        if (!res.ok) console.error('send-push-notification failed:', res.status)
      } catch (e) {
        console.error('send-push-notification exception:', e)
      }
    }
  }

  // 3. Optional future Telegram channel.
  if (channels.includes('telegram')) {
    const lang = recipient.language ?? 'ru'
    telegramSent = await deliverTelegram(supabase, recipient, localized[lang], url)
  }

  return { ok: inApp || pushSent || telegramSent, inApp, pushSent, telegramSent }
}
