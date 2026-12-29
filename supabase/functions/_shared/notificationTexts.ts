import type { Language, LocalizedPush } from './pushText.ts'

type Text = { title: string; body: string }
const time = (value: unknown) => String(value ?? '').slice(0, 5)
const localized = (build: (language: Language) => Text): LocalizedPush => ({
  ru: build('ru'),
  kk: build('kk'),
  en: build('en'),
})
const pick = (language: Language, ru: string, kk: string, en: string) => ({ ru, kk, en })[language]

export const studentLabel = (name: string | null | undefined, language: Language) =>
  name || pick(language, 'Ученик', 'Оқушы', 'A student')

// Reasons are stored as text, in the language of the person who picked them.
const REASONS: Record<Language, string>[] = [
  { ru: 'Изменились планы', kk: 'Жоспарлар өзгерді', en: 'Plans changed' },
  { ru: 'Стало плохо', kk: 'Жаман болды', en: 'Feeling unwell' },
  { ru: 'Семейные обстоятельства', kk: 'Отбасылық жағдайлар', en: 'Family circumstances' },
  { ru: 'Поменялся график', kk: 'Кестем өзгерді', en: 'Schedule changed' },
  { ru: 'Хочу перенести запись', kk: 'Жазбаны ауыстырғым келеді', en: 'Want to reschedule' },
]

export function reasonsText(reasons: string[] | null | undefined, language: Language): string {
  return (reasons ?? [])
    .map((reason) => REASONS.find((known) => Object.values(known).includes(reason))?.[language] ?? reason)
    .join(', ')
}

// The Kazakh names are listed: Deno's Intl data for "kk" depends on the runtime build.
const MONTHS_KK = ['қаңтар', 'ақпан', 'наурыз', 'сәуір', 'мамыр', 'маусым', 'шілде', 'тамыз', 'қыркүйек', 'қазан', 'қараша', 'желтоқсан']

/** "11 декабря" / "11 желтоқсан" / "11 December", with the year when asked. */
export function dayText(value: string | null | undefined, language: Language, withYear = false): string {
  const date = new Date(value ?? '')
  if (!value || Number.isNaN(date.getTime())) return value ?? ''
  if (language === 'kk') {
    const day = `${date.getUTCDate()} ${MONTHS_KK[date.getUTCMonth()]}`
    return withYear ? `${date.getUTCFullYear()} ж. ${day}` : day
  }
  return new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : 'ru-RU', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
    ...(withYear && { year: 'numeric' }),
  }).format(date)
}

const SHORT_DAY: Record<Language, { months: string[]; weekdays: string[] }> = {
  ru: {
    months: ['янв.', 'февр.', 'мар.', 'апр.', 'мая', 'июн.', 'июл.', 'авг.', 'сент.', 'окт.', 'нояб.', 'дек.'],
    weekdays: ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'],
  },
  kk: {
    months: ['қаң.', 'ақп.', 'нау.', 'сәу.', 'мам.', 'мау.', 'шіл.', 'там.', 'қыр.', 'қаз.', 'қар.', 'жел.'],
    weekdays: ['Жс', 'Дс', 'Сс', 'Ср', 'Бс', 'Жм', 'Сб'],
  },
  en: {
    months: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    weekdays: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  },
}

/** "2026-12-11" → "11 дек., Пт" */
function shortDay(value: string, language: Language): string {
  const date = new Date(`${value}T00:00:00Z`)
  if (Number.isNaN(date.getTime())) return value
  const { months, weekdays } = SHORT_DAY[language]
  return `${date.getUTCDate()} ${months[date.getUTCMonth()]}, ${weekdays[date.getUTCDay()]}`
}

export function newBookingText(b: { student?: string | null; product: string; date: string; time: string }): LocalizedPush {
  return localized((l) => {
    const name = studentLabel(b.student, l)
    return {
      title: pick(l, 'Новая запись!', 'Жаңа жазба!', 'New booking!'),
      body: pick(
        l,
        `${name} записался на "${b.product}" на ${b.date} в ${time(b.time)}`,
        `${name} "${b.product}" сабағына ${b.date} күні ${time(b.time)} уақытына жазылды`,
        `${name} booked "${b.product}" for ${b.date} at ${time(b.time)}`,
      ),
    }
  })
}

type Cancellation = {
  user_name: string | null
  product_title: string
  slot_date: string
  slot_time: string
  cancelled_by?: string | null
  cancellation_reasons?: string[] | null
  cancellation_comment?: string | null
}

export function bookingCancelledText(c: Cancellation): LocalizedPush {
  return localized((l) => {
    const name = studentLabel(c.user_name, l)
    const reasons = reasonsText(c.cancellation_reasons, l)
    const why = c.cancellation_comment ? `\n"${c.cancellation_comment}"` : reasons ? `\n${reasons}` : ''
    return {
      title: pick(l, 'Запись отменена', 'Жазба жойылды', 'Booking cancelled'),
      body: pick(
        l,
        `${name} отменил запись на "${c.product_title}" на ${c.slot_date} в ${time(c.slot_time)}`,
        `${name} "${c.product_title}" сабағына ${c.slot_date} күні ${time(c.slot_time)} жазбасын жойды`,
        `${name} cancelled the booking for "${c.product_title}" on ${c.slot_date} at ${time(c.slot_time)}`,
      ) + why,
    }
  })
}

export function lessonCancelledText(c: Cancellation): LocalizedPush {
  const byTeacher = c.cancelled_by === 'teacher'
  return localized((l) => ({
    title: byTeacher
      ? pick(l, 'Учитель отменил занятие', 'Мұғалім сабақты болдырмады', 'The teacher cancelled the lesson')
      : pick(l, 'Автор отменил занятие', 'Автор сабақты болдырмады', 'The author cancelled the lesson'),
    body: pick(
      l,
      `Занятие "${c.product_title}" на ${c.slot_date} в ${time(c.slot_time)} отменено`,
      `"${c.product_title}" сабағы ${c.slot_date} күні ${time(c.slot_time)} болмайды`,
      `"${c.product_title}" on ${c.slot_date} at ${time(c.slot_time)} is cancelled`,
    ),
  }))
}

export function purchaseConfirmedText(product: string | null | undefined): LocalizedPush {
  return localized((l) => {
    const name = product || pick(l, 'продукт', 'өнім', 'the product')
    return {
      title: pick(l, 'Доступ открыт!', 'Қолжетімділік ашылды!', 'Access is open!'),
      body: pick(
        l,
        `Оплата за "${name}" подтверждена. Материалы и расписание уже доступны.`,
        `"${name}" төлемі расталды. Материалдар мен кесте қолжетімді.`,
        `Payment for "${name}" is confirmed. Materials and the schedule are available now.`,
      ),
    }
  })
}

export function lessonMovedText(r: {
  product_title?: string | null
  new_date: string
  new_time: string
  reasons?: string[] | null
  comment?: string | null
}, withReason: boolean): LocalizedPush {
  return localized((l) => {
    const to = `${shortDay(r.new_date, l)}, ${time(r.new_time)}`
    const reason = withReason ? r.comment || reasonsText(r.reasons, l) : ''
    return {
      title: r.product_title || pick(l, 'Урок перенесён', 'Сабақ ауыстырылды', 'Lesson moved'),
      body: pick(l, `Урок перенесён на ${to}`, `Сабақтың жаңа уақыты: ${to}`, `The lesson is moved to ${to}`) +
        (reason ? `. ${pick(l, 'Причина', 'Себебі', 'Reason')}: ${reason}` : ''),
    }
  })
}

type Request = { product_title: string; old_date: string; old_time: string; new_date: string; new_time: string }

export function rescheduleRequestText(r: Request, from: 'student' | 'teacher', student?: string | null): LocalizedPush {
  return localized((l) => {
    const who = from === 'student' ? studentLabel(student, l) : pick(l, 'Преподаватель', 'Мұғалім', 'The teacher')
    const before = `${r.old_date} ${time(r.old_time)}`
    const after = `${r.new_date} ${time(r.new_time)}`
    return {
      title: from === 'student'
        ? pick(l, 'Запрос на перенос', 'Ауыстыру сұранысы', 'Reschedule request')
        : pick(l, 'Запрос на перенос от преподавателя', 'Мұғалімнен ауыстыру сұранысы', 'Reschedule request from the teacher'),
      body: pick(
        l,
        `${who} просит перенести "${r.product_title}" с ${before} на ${after}`,
        `${who} "${r.product_title}" сабағын ауыстыруды сұрайды: ${before} → ${after}`,
        `${who} asks to move "${r.product_title}" from ${before} to ${after}`,
      ),
    }
  })
}

export function rescheduleResponseText(
  r: Omit<Request, 'old_date' | 'old_time'> & { response_comment?: string | null },
  approved: boolean,
  to: 'student' | 'teacher',
  student?: string | null,
): LocalizedPush {
  const comment = r.response_comment ? `. ${r.response_comment}` : ''
  return localized((l) => {
    const after = `${r.new_date} ${time(r.new_time)}`
    if (to === 'student') {
      return {
        title: approved
          ? pick(l, 'Перенос подтверждён ✅', 'Ауыстыру расталды ✅', 'Reschedule approved ✅')
          : pick(l, 'Перенос отклонён ❌', 'Ауыстыру қабылданбады ❌', 'Reschedule declined ❌'),
        body: (approved
          ? pick(
            l,
            `Урок "${r.product_title}" перенесён на ${after}`,
            `"${r.product_title}" сабағының жаңа уақыты: ${after}`,
            `"${r.product_title}" is moved to ${after}`,
          )
          : pick(
            l,
            `Запрос на перенос "${r.product_title}" отклонён`,
            `"${r.product_title}" ауыстыру сұранысы қабылданбады`,
            `The request to move "${r.product_title}" was declined`,
          )) + comment,
      }
    }
    const name = studentLabel(student, l)
    return {
      title: approved
        ? pick(l, 'Перенос подтверждён учеником ✅', 'Оқушы ауыстыруды растады ✅', 'The student approved the reschedule ✅')
        : pick(l, 'Перенос отклонён учеником ❌', 'Оқушы ауыстыруды қабылдамады ❌', 'The student declined the reschedule ❌'),
      body: (approved
        ? pick(
          l,
          `${name} подтвердил перенос "${r.product_title}" на ${after}`,
          `${name} "${r.product_title}" сабағын ауыстыруды растады: ${after}`,
          `${name} approved moving "${r.product_title}" to ${after}`,
        )
        : pick(
          l,
          `${name} отклонил запрос на перенос "${r.product_title}"`,
          `${name} "${r.product_title}" ауыстыру сұранысын қабылдамады`,
          `${name} declined the request to move "${r.product_title}"`,
        )) + comment,
    }
  })
}

export function materialsUnlockedText(titles: string[], product: string | null | undefined): LocalizedPush {
  return localized((l) => {
    const name = product || pick(l, 'продукте', 'өнім', 'the product')
    return {
      title: pick(l, 'Новый материал доступен! 📚', 'Жаңа материал қолжетімді! 📚', 'New material available! 📚'),
      body: titles.length === 1
        ? pick(
          l,
          `Материал "${titles[0]}" теперь доступен в "${name}"`,
          `"${name}": "${titles[0]}" материалы қолжетімді`,
          `"${titles[0]}" is now available in "${name}"`,
        )
        : pick(
          l,
          `Новые материалы в "${name}": ${titles.length}`,
          `"${name}" ішіндегі жаңа материалдар: ${titles.length}`,
          `New materials in "${name}": ${titles.length}`,
        ),
    }
  })
}

export function lessonReminderText(r: {
  product_title: string | null
  slot_date: string | null
  slot_time: string | null
  reminder_type: string
}, forSeller: boolean): LocalizedPush {
  return localized((l) => {
    const name = `"${r.product_title ?? ''}"`
    if (r.reminder_type === '24h') {
      const day = dayText(r.slot_date, l)
      return {
        title: forSeller
          ? pick(l, 'Завтра урок!', 'Ертең сабақ!', 'Lesson tomorrow!')
          : pick(l, 'Завтра занятие!', 'Ертең сабақ!', 'Lesson tomorrow!'),
        body: pick(
          l,
          `${name} состоится ${day} в ${time(r.slot_time)}`,
          `${name}: ${day}, ${time(r.slot_time)}`,
          `${name} is on ${day} at ${time(r.slot_time)}`,
        ),
      }
    }
    return {
      title: forSeller
        ? pick(l, 'Скоро урок!', 'Жақында сабақ!', 'Lesson soon!')
        : pick(l, 'Скоро занятие!', 'Жақында сабақ!', 'Lesson soon!'),
      body: forSeller
        ? pick(l, `${name} через 2 часа`, `${name} 2 сағаттан кейін`, `${name} is in 2 hours`)
        : pick(l, `${name} начнётся через 2 часа`, `${name} 2 сағаттан кейін басталады`, `${name} starts in 2 hours`),
    }
  })
}

export function renewalText(product: string, periodEnd: string): LocalizedPush {
  return localized((l) => {
    const end = dayText(periodEnd, l, true)
    return {
      title: pick(l, 'Скоро продление подписки', 'Жазылымды ұзарту уақыты жақындады', 'Your subscription renews soon'),
      body: pick(
        l,
        `${product}: оплатите следующий период до ${end}`,
        `${product}: келесі кезеңді төлеу мерзімі: ${end}`,
        `${product}: pay for the next period by ${end}`,
      ),
    }
  })
}

export function renewalEmailHtml(product: string, periodEnd: string, url: string, l: Language): string {
  const end = dayText(periodEnd, l, true)
  return [
    pick(l, 'Здравствуйте!', 'Сәлеметсіз бе!', 'Hello!'),
    pick(
      l,
      `Подписка на «${product}» заканчивается ${end}.`,
      `«${product}» жазылымының аяқталу күні: ${end}.`,
      `Your subscription to “${product}” ends on ${end}.`,
    ),
    pick(
      l,
      'Оплатите следующий период, чтобы сохранить доступ:',
      'Қолжетімділікті сақтау үшін келесі кезеңді төлеңіз:',
      'Pay for the next period to keep your access:',
    ),
    `<a href="${url}">${url}</a>`,
    pick(
      l,
      'Доступ продолжается, пока вы оплачиваете подписку.',
      'Жазылымды төлеп тұрған кезде қолжетімділік сақталады.',
      'Your access continues while you pay for the subscription.',
    ),
  ].map((line) => `<p>${line}</p>`).join('')
}
