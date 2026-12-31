import type { Language } from "./translations";

export interface TopicTranslation {
  ru: string;
  kk: string;
  en: string;
}

export interface TopicGroupDef {
  id: string;
  name_ru: string;
  name_kk: string;
  name_en: string;
  topics: string[];
}

export interface SubcategoryDef {
  slug: string;
  emoji: string;
  name_ru: string;
  name_kk: string;
  name_en: string;
  topics: string[];
}

export interface CategoryDef {
  slug: string;
  emoji: string;
  name_ru: string;
  name_kk: string;
  name_en: string;
  subcategories: SubcategoryDef[];
  topicGroups: TopicGroupDef[];
}

export interface LocalizedTopic {
  emoji: string;
  text: string;
  full: string;
}

export interface GroupedTopicItem<T extends { name: string; normalized_name: string }> {
  item: T;
  label: LocalizedTopic;
}

export interface TopicGroupSection<T extends { name: string; normalized_name: string }> {
  id: string;
  title: string;
  items: GroupedTopicItem<T>[];
}

const TOPIC_TRANSLATIONS: Record<string, { kk: string; en: string }> = {
  "английский": { kk: "Ағылшын", en: "English" },
  "казахский": { kk: "Қазақ тілі", en: "Kazakh" },
  "русский язык": { kk: "Орыс тілі", en: "Russian" },
  "китайский": { kk: "Қытай тілі", en: "Chinese" },
  "турецкий": { kk: "Түрік тілі", en: "Turkish" },
  "корейский": { kk: "Корей тілі", en: "Korean" },
  "испанский": { kk: "Испан тілі", en: "Spanish" },
  "немецкий": { kk: "Неміс тілі", en: "German" },
  "французский": { kk: "Француз тілі", en: "French" },
  "ент": { kk: "ҰБТ", en: "ENT" },
  "ielts": { kk: "IELTS", en: "IELTS" },
  "toefl": { kk: "TOEFL", en: "TOEFL" },
  "sat": { kk: "SAT", en: "SAT" },
  "ниш": { kk: "НЗМ", en: "NIS" },
  "ктл": { kk: "БИЛ", en: "BIL" },
  "рфмш": { kk: "РФММ", en: "RFMS" },
  "поступление": { kk: "Оқуға түсу", en: "Admissions" },
  "пробный тест": { kk: "Сынақ тест", en: "Mock test" },
  "математика": { kk: "Математика", en: "Math" },
  "физика": { kk: "Физика", en: "Physics" },
  "химия": { kk: "Химия", en: "Chemistry" },
  "биология": { kk: "Биология", en: "Biology" },
  "программирование": { kk: "Бағдарламалау", en: "Programming" },
  "ии": { kk: "ЖИ", en: "AI" },
  "облако": { kk: "Бұлт", en: "Cloud" },
  "дизайн": { kk: "Дизайн", en: "Design" },
  "презентация": { kk: "Презентация", en: "Slides" },
  "бизнес": { kk: "Бизнес", en: "Business" },
  "маркетинг": { kk: "Маркетинг", en: "Marketing" },
  "smm": { kk: "SMM", en: "SMM" },
  "продажи": { kk: "Сату", en: "Sales" },
  "стартап": { kk: "Стартап", en: "Startup" },
  "нетворкинг": { kk: "Нетворкинг", en: "Networking" },
  "финансы": { kk: "Қаржы", en: "Finance" },
  "инвестиции": { kk: "Инвестиция", en: "Investing" },
  "трейдинг": { kk: "Трейдинг", en: "Trading" },
  "крипта": { kk: "Крипта", en: "Crypto" },
  "психология": { kk: "Психология", en: "Psychology" },
  "саморазвитие": { kk: "Өзін-өзі дамыту", en: "Self-growth" },
  "лидерство": { kk: "Көшбасшылық", en: "Leadership" },
  "выступление": { kk: "Сөз сөйлеу", en: "Speaking" },
  "продуктивность": { kk: "Өнімділік", en: "Productivity" },
  "планирование": { kk: "Жоспарлау", en: "Planning" },
  "вокал": { kk: "Вокал", en: "Vocal" },
  "музыка": { kk: "Музыка", en: "Music" },
  "рисование": { kk: "Сурет", en: "Drawing" },
  "фотография": { kk: "Фотография", en: "Photography" },
  "монтаж": { kk: "Монтаж", en: "Editing" },
  "видео": { kk: "Бейне", en: "Video" },
  "кино": { kk: "Кино", en: "Cinema" },
  "кулинария": { kk: "Аспаздық", en: "Cooking" },
  "шахматы": { kk: "Шахмат", en: "Chess" },
  "киберспорт": { kk: "Киберспорт", en: "Esports" },
  "игра": { kk: "Ойын", en: "Gaming" },
  "фитнес": { kk: "Фитнес", en: "Fitness" },
  "йога": { kk: "Йога", en: "Yoga" },
  "пилатес": { kk: "Пилатес", en: "Pilates" },
  "бег": { kk: "Жүгіру", en: "Running" },
  "забег": { kk: "Жүгіріс", en: "Race" },
  "танцы": { kk: "Би", en: "Dance" },
  "здоровье": { kk: "Денсаулық", en: "Health" },
  "нутрициология": { kk: "Нутрициология", en: "Nutrition" },
  "питание": { kk: "Тамақтану", en: "Diet" },
  "спортзал": { kk: "Спортзал", en: "Gym" },
  "бассейн": { kk: "Бассейн", en: "Pool" },
  "баня": { kk: "Монша", en: "Bathhouse" },
  "спа": { kk: "Спа", en: "Spa" },
  "красота": { kk: "Сұлулық", en: "Beauty" },
  "компьютерный клуб": { kk: "Компьютер клубы", en: "Gaming club" },
  "образование": { kk: "Білім", en: "Education" },
  "театр": { kk: "Театр", en: "Theatre" },
  "концерт": { kk: "Концерт", en: "Concert" },
  "выставка": { kk: "Көрме", en: "Exhibition" },
  "шоу": { kk: "Шоу", en: "Show" },
  "стендап": { kk: "Стендап", en: "Standup" },
  "фестиваль": { kk: "Фестиваль", en: "Festival" },
  "вечеринка": { kk: "Кеш", en: "Party" },
  "дискотека": { kk: "Дискотека", en: "Disco" },
  "парк развлечений": { kk: "Ойын паркі", en: "Fun park" },
  "квест": { kk: "Квест", en: "Quest" },
  "экскурсия": { kk: "Экскурсия", en: "Tour" },
};

export function normalizeTopicKey(raw: string): string {
  return (raw || "")
    .replace(/\p{Extended_Pictographic}|\p{Emoji_Presentation}|\p{Regional_Indicator}|\uFE0F|\u200D/gu, " ")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

export function splitTopicEmoji(raw: string): { emoji: string; text: string } {
  const trimmed = (raw || "").trim().replace(/\s+/g, " ");
  const match = trimmed.match(/^((?:\p{Extended_Pictographic}|\p{Emoji_Presentation}|\p{Regional_Indicator}|\uFE0F|\u200D)+\s*)(.*)$/u);
  if (match) {
    return { emoji: match[1].trim(), text: match[2].trim() };
  }
  return { emoji: "", text: trimmed };
}

export function localizeTopicLabel(raw: string, language: Language): LocalizedTopic {
  const { emoji, text } = splitTopicEmoji(raw);
  const key = normalizeTopicKey(text);
  const aliasKey =
    key === "ai"
      ? "ии"
      : key === "английский язык"
        ? "английский"
        : key === "казахский язык"
          ? "казахский"
          : key === "китайский язык"
            ? "китайский"
            : key === "турецкий язык"
              ? "турецкий"
              : key === "корейский язык"
                ? "корейский"
                : key === "испанский язык"
                  ? "испанский"
                  : key === "немецкий язык"
                    ? "немецкий"
                    : key;
  const translated = TOPIC_TRANSLATIONS[aliasKey];
  const finalText =
    language === "ru"
      ? text
      : translated
        ? language === "kk"
          ? translated.kk
          : translated.en
        : text;
  const full = emoji ? `${emoji} ${finalText}` : finalText;
  return { emoji, text: finalText, full };
}

function g(
  id: string,
  name_ru: string,
  name_kk: string,
  name_en: string,
  topics: string[],
): TopicGroupDef {
  return { id, name_ru, name_kk, name_en, topics };
}

function flattenGroups(groups: TopicGroupDef[]): string[] {
  return Array.from(new Set(groups.flatMap((group) => group.topics)));
}

const LESSONS_GROUPS: TopicGroupDef[] = [
  g("languages", "Языки", "Тілдер", "Languages", [
    "🇬🇧 Английский",
    "🇰🇿 Казахский",
    "🇷🇺 Русский язык",
    "🇨🇳 Китайский",
    "🇹🇷 Турецкий",
    "🇰🇷 Корейский",
    "🇪🇸 Испанский",
    "🇩🇪 Немецкий",
  ]),
  g("exams", "Экзамены", "Емтихандар", "Exams", [
    "🇰🇿 ЕНТ",
    "📜 IELTS",
    "📜 TOEFL",
    "🎓 SAT",
    "🏫 НИШ",
    "🏫 КТЛ",
    "📐 РФМШ",
  ]),
  g("school", "Школьные предметы", "Мектеп пәндері", "School subjects", [
    "🔢 Математика",
    "🧲 Физика",
    "🧪 Химия",
    "🧬 Биология",
  ]),
  g("it", "IT", "IT", "IT", ["💻 Программирование", "🤖 ИИ"]),
  g("design", "Дизайн", "Дизайн", "Design", ["🎨 Дизайн"]),
  g("business", "Бизнес", "Бизнес", "Business", ["💼 Бизнес", "📈 Маркетинг", "📱 SMM"]),
  g("finance", "Финансы", "Қаржы", "Finance", ["💳 Финансы", "📊 Инвестиции", "📈 Трейдинг"]),
  g("psychology", "Психология", "Психология", "Psychology", ["🧠 Психология"]),
  g("creativity", "Творчество", "Шығармашылық", "Creativity", ["🎤 Вокал", "🎸 Музыка", "🖌️ Рисование", "♟️ Шахматы"]),
  g("sport", "Спорт", "Спорт", "Sports", ["🏋️ Фитнес", "🧘 Йога", "💃 Танцы"]),
  g("health", "Здоровье", "Денсаулық", "Health", ["🥗 Здоровье"]),
];

const CONSULTATIONS_GROUPS: TopicGroupDef[] = [
  g("business", "Бизнес", "Бизнес", "Business", ["💼 Бизнес", "📈 Маркетинг", "📱 SMM", "🤝 Продажи", "🚀 Стартап"]),
  g("finance", "Финансы", "Қаржы", "Finance", ["💳 Финансы", "📊 Инвестиции", "📈 Трейдинг"]),
  g("psychology", "Психология", "Психология", "Psychology", ["🧠 Психология", "🌱 Саморазвитие", "🚀 Лидерство"]),
  g("education", "Образование", "Білім", "Education", ["🎓 Поступление", "📜 IELTS", "🎓 SAT", "🇰🇿 ЕНТ"]),
  g("it", "IT", "IT", "IT", ["💻 Программирование", "🤖 ИИ"]),
  g("design", "Дизайн", "Дизайн", "Design", ["🎨 Дизайн"]),
  g("health", "Здоровье", "Денсаулық", "Health", ["🥗 Нутрициология", "💚 Здоровье"]),
  g("sport", "Спорт", "Спорт", "Sports", ["🏋️ Фитнес", "🧘 Йога"]),
];

const COURSES_GROUPS: TopicGroupDef[] = [
  g("languages", "Языки", "Тілдер", "Languages", [
    "🇬🇧 Английский",
    "🇰🇿 Казахский",
    "🇷🇺 Русский язык",
    "🇨🇳 Китайский",
    "🇹🇷 Турецкий",
    "🇰🇷 Корейский",
    "🇪🇸 Испанский",
    "🇩🇪 Немецкий",
  ]),
  g("exams", "Экзамены", "Емтихандар", "Exams", [
    "🇰🇿 ЕНТ",
    "📜 IELTS",
    "📜 TOEFL",
    "🎓 SAT",
    "🏫 НИШ",
    "🏫 КТЛ",
    "📐 РФМШ",
    "🎓 Поступление",
  ]),
  g("school", "Школьные предметы", "Мектеп пәндері", "School subjects", [
    "🔢 Математика",
    "🧲 Физика",
    "🧪 Химия",
    "🧬 Биология",
  ]),
  g("it", "IT", "IT", "IT", ["💻 Программирование", "🤖 ИИ"]),
  g("design", "Дизайн", "Дизайн", "Design", ["🎨 Дизайн"]),
  g("business", "Бизнес", "Бизнес", "Business", ["💼 Бизнес", "📈 Маркетинг", "📱 SMM", "🤝 Продажи"]),
  g("finance", "Финансы", "Қаржы", "Finance", ["💳 Финансы", "📊 Инвестиции", "📈 Трейдинг", "🪙 Крипта"]),
  g("psychology", "Психология", "Психология", "Psychology", ["🧠 Психология", "🌱 Саморазвитие", "🚀 Лидерство", "🎤 Выступление"]),
  g("creativity", "Творчество", "Шығармашылық", "Creativity", ["🎤 Вокал", "🎸 Музыка", "🖌️ Рисование", "📷 Фотография", "✂️ Монтаж", "🍳 Кулинария"]),
  g("sport", "Спорт", "Спорт", "Sports", ["🏋️ Фитнес", "🧘 Йога", "💃 Танцы"]),
  g("health", "Здоровье", "Денсаулық", "Health", ["🥗 Нутрициология", "💚 Здоровье"]),
];

const GUIDES_GROUPS: TopicGroupDef[] = [
  g("education", "Образование", "Білім", "Education", ["🎓 Поступление", "📜 IELTS", "📜 TOEFL", "🎓 SAT", "🇰🇿 ЕНТ", "🇬🇧 Английский", "🇰🇿 Казахский"]),
  g("it", "IT", "IT", "IT", ["💻 Программирование", "🤖 ИИ"]),
  g("design", "Дизайн", "Дизайн", "Design", ["🎨 Дизайн"]),
  g("business", "Бизнес", "Бизнес", "Business", ["💼 Бизнес", "📈 Маркетинг", "📱 SMM", "🤝 Продажи"]),
  g("finance", "Финансы", "Қаржы", "Finance", ["💳 Финансы", "📊 Инвестиции", "📈 Трейдинг", "🪙 Крипта"]),
  g("psychology", "Психология", "Психология", "Psychology", ["🧠 Психология", "🌱 Саморазвитие", "⚡ Продуктивность"]),
  g("health", "Здоровье", "Денсаулық", "Health", ["🥗 Нутрициология", "💚 Здоровье"]),
  g("sport", "Спорт", "Спорт", "Sports", ["🏋️ Фитнес", "🧘 Йога"]),
  g("creativity", "Творчество", "Шығармашылық", "Creativity", ["📷 Фотография", "✂️ Монтаж", "🍳 Кулинария"]),
];

const CHECKLISTS_GROUPS: TopicGroupDef[] = [
  g("education", "Образование", "Білім", "Education", ["🎓 Поступление", "📜 IELTS", "🎓 SAT", "🇰🇿 ЕНТ", "🇬🇧 Английский"]),
  g("business", "Бизнес", "Бизнес", "Business", ["💼 Бизнес", "📈 Маркетинг", "📱 SMM", "🤝 Продажи"]),
  g("finance", "Финансы", "Қаржы", "Finance", ["💳 Финансы", "📊 Инвестиции"]),
  g("psychology", "Психология", "Психология", "Psychology", ["🧠 Психология", "🌱 Саморазвитие", "⚡ Продуктивность"]),
  g("it", "IT", "IT", "IT", ["💻 Программирование", "🤖 ИИ"]),
  g("design", "Дизайн", "Дизайн", "Design", ["🎨 Дизайн"]),
  g("health", "Здоровье", "Денсаулық", "Health", ["💚 Здоровье", "🥗 Питание"]),
  g("sport", "Спорт", "Спорт", "Sports", ["🏋️ Фитнес"]),
];

const TEMPLATES_GROUPS: TopicGroupDef[] = [
  g("design", "Дизайн", "Дизайн", "Design", ["🎨 Дизайн", "📊 Презентация"]),
  g("business", "Бизнес", "Бизнес", "Business", ["💼 Бизнес", "📈 Маркетинг", "📱 SMM", "🤝 Продажи"]),
  g("finance", "Финансы", "Қаржы", "Finance", ["💳 Финансы", "📊 Инвестиции"]),
  g("productivity", "Продуктивность", "Өнімділік", "Productivity", ["⚡ Продуктивность", "📅 Планирование"]),
  g("it", "IT", "IT", "IT", ["💻 Программирование", "🤖 ИИ"]),
  g("education", "Образование", "Білім", "Education", ["🎓 Поступление", "📜 IELTS", "🇰🇿 ЕНТ"]),
  g("creativity", "Творчество", "Шығармашылық", "Creativity", ["✂️ Монтаж", "📷 Фотография"]),
];

const BOOKS_GROUPS: TopicGroupDef[] = [
  g("business", "Бизнес", "Бизнес", "Business", ["💼 Бизнес", "📈 Маркетинг", "🤝 Продажи"]),
  g("finance", "Финансы", "Қаржы", "Finance", ["💳 Финансы", "📊 Инвестиции", "📈 Трейдинг"]),
  g("psychology", "Психология", "Психология", "Psychology", ["🧠 Психология", "🌱 Саморазвитие", "🚀 Лидерство"]),
  g("languages", "Языки", "Тілдер", "Languages", ["🇬🇧 Английский", "🇰🇿 Казахский", "🇷🇺 Русский язык"]),
  g("exams", "Экзамены", "Емтихандар", "Exams", ["📜 IELTS", "🎓 SAT", "🇰🇿 ЕНТ", "🎓 Поступление"]),
  g("it", "IT", "IT", "IT", ["💻 Программирование", "🤖 ИИ"]),
  g("design", "Дизайн", "Дизайн", "Design", ["🎨 Дизайн"]),
  g("health", "Здоровье", "Денсаулық", "Health", ["💚 Здоровье", "🥗 Нутрициология"]),
  g("creativity", "Творчество", "Шығармашылық", "Creativity", ["🍳 Кулинария", "🖌️ Рисование", "📷 Фотография"]),
];

const PROGRAMS_GROUPS: TopicGroupDef[] = [
  g("sport", "Спорт", "Спорт", "Sports", ["🏋️ Фитнес", "🧘 Йога", "🤸 Пилатес", "🏃 Бег", "💃 Танцы"]),
  g("health", "Здоровье", "Денсаулық", "Health", ["🥗 Нутрициология", "💚 Здоровье", "🍽️ Питание"]),
  g("exams", "Экзамены", "Емтихандар", "Exams", ["🇰🇿 ЕНТ", "📜 IELTS", "📜 TOEFL", "🎓 SAT", "🏫 НИШ", "🏫 КТЛ", "📐 РФМШ", "🎓 Поступление"]),
  g("languages", "Языки", "Тілдер", "Languages", ["🇬🇧 Английский", "🇰🇿 Казахский", "🇨🇳 Китайский"]),
  g("school", "Школьные предметы", "Мектеп пәндері", "School subjects", ["🔢 Математика", "🧲 Физика", "🧪 Химия", "🧬 Биология"]),
  g("it", "IT", "IT", "IT", ["💻 Программирование", "🤖 ИИ"]),
  g("design", "Дизайн", "Дизайн", "Design", ["🎨 Дизайн"]),
  g("business", "Бизнес", "Бизнес", "Business", ["💼 Бизнес", "📈 Маркетинг", "📱 SMM"]),
  g("psychology", "Психология", "Психология", "Psychology", ["🧠 Психология", "🌱 Саморазвитие"]),
];

const MEMBERSHIPS_GROUPS: TopicGroupDef[] = [
  g("sport", "Спорт", "Спорт", "Sports", ["🏋️ Спортзал", "🏊 Бассейн", "💪 Фитнес", "🧘 Йога", "🤸 Пилатес", "💃 Танцы"]),
  g("leisure", "Отдых", "Демалыс", "Relaxation", ["🧖 Баня", "💆 Спа"]),
  g("beauty", "Красота", "Сұлулық", "Beauty", ["💅 Красота"]),
  g("games", "Игры", "Ойындар", "Games", ["🖥️ Компьютерный клуб"]),
];

const SERVICES_GROUPS: TopicGroupDef[] = [
  g("it", "IT", "IT", "IT", ["🤖 ИИ", "☁️ Облако"]),
  g("design", "Дизайн", "Дизайн", "Design", ["🎨 Дизайн"]),
  g("media", "Медиа", "Медиа", "Media", ["🎬 Видео", "✂️ Монтаж", "🎵 Музыка", "🎞️ Кино"]),
  g("productivity", "Продуктивность", "Өнімділік", "Productivity", ["⚡ Продуктивность"]),
  g("education", "Образование", "Білім", "Education", ["📚 Образование"]),
  g("games", "Игры", "Ойындар", "Games", ["🎮 Игра"]),
];

const COMMUNITIES_GROUPS: TopicGroupDef[] = [
  g("business", "Бизнес", "Бизнес", "Business", ["💼 Бизнес", "📈 Маркетинг", "📱 SMM", "🤝 Нетворкинг", "🚀 Стартап"]),
  g("finance", "Финансы", "Қаржы", "Finance", ["💳 Финансы", "📊 Инвестиции", "📈 Трейдинг", "🪙 Крипта"]),
  g("it", "IT", "IT", "IT", ["💻 Программирование", "🤖 ИИ"]),
  g("design", "Дизайн", "Дизайн", "Design", ["🎨 Дизайн"]),
  g("languages", "Языки", "Тілдер", "Languages", ["🇬🇧 Английский", "🇰🇿 Казахский"]),
  g("psychology", "Психология", "Психология", "Psychology", ["🧠 Психология", "🌱 Саморазвитие", "🚀 Лидерство"]),
  g("sport", "Спорт", "Спорт", "Sports", ["🏋️ Фитнес", "🧘 Йога"]),
  g("games", "Игры", "Ойындар", "Games", ["🎮 Киберспорт", "♟️ Шахматы"]),
];

const EVENTS_GROUPS: TopicGroupDef[] = [
  g("business", "Бизнес", "Бизнес", "Business", ["💼 Бизнес", "📈 Маркетинг", "🤝 Нетворкинг", "🚀 Стартап", "🚀 Лидерство", "🎤 Выступление"]),
  g("finance", "Финансы", "Қаржы", "Finance", ["💳 Финансы", "📊 Инвестиции"]),
  g("it", "IT", "IT", "IT", ["💻 Программирование", "🤖 ИИ"]),
  g("languages", "Языки", "Тілдер", "Languages", ["🇬🇧 Английский", "🇰🇿 Казахский"]),
  g("exams", "Экзамены", "Емтихандар", "Exams", ["📝 Пробный тест", "🇰🇿 ЕНТ", "📜 IELTS", "🎓 SAT"]),
  g("culture", "Культура", "Мәдениет", "Culture", ["🎞️ Кино", "🎭 Театр", "🎤 Концерт", "🖼️ Выставка", "🎪 Шоу", "😂 Стендап"]),
  g("leisure", "Досуг", "Бос уақыт", "Leisure", ["🎉 Фестиваль", "🎧 Вечеринка", "💃 Дискотека", "🎢 Парк развлечений", "🧩 Квест", "🚶 Экскурсия"]),
  g("sport", "Спорт", "Спорт", "Sports", ["🏋️ Фитнес", "🧘 Йога", "💃 Танцы", "🏃 Забег"]),
  g("games", "Игры", "Ойындар", "Games", ["🎮 Киберспорт", "♟️ Шахматы"]),
  g("creativity", "Творчество", "Шығармашылық", "Creativity", ["🖌️ Рисование", "📷 Фотография", "✂️ Монтаж", "🎵 Музыка", "🍳 Кулинария"]),
  g("psychology", "Психология", "Психология", "Psychology", ["🧠 Психология"]),
  g("health", "Здоровье", "Денсаулық", "Health", ["🥗 Нутрициология"]),
];

const LESSONS_TOPICS = flattenGroups(LESSONS_GROUPS);
const BOOKS_TOPICS = flattenGroups(BOOKS_GROUPS);
const PROGRAMS_WORKOUT_TOPICS = flattenGroups(PROGRAMS_GROUPS.filter((group) => group.id === "sport" || group.id === "health"));
const PROGRAMS_NUTRITION_TOPICS = flattenGroups(PROGRAMS_GROUPS.filter((group) => group.id === "health" || group.id === "sport"));
const PROGRAMS_EDUCATION_TOPICS = flattenGroups(PROGRAMS_GROUPS.filter((group) => group.id !== "sport" && group.id !== "health"));
const EVENTS_TOPICS = flattenGroups(EVENTS_GROUPS);

export const TAXONOMY_DEFINITIONS: CategoryDef[] = [
  {
    slug: "lessons",
    emoji: "🧑‍🏫",
    name_ru: "Уроки",
    name_kk: "Сабақтар",
    name_en: "Lessons",
    subcategories: [
      { slug: "individual", emoji: "👤", name_ru: "Индивидуально", name_kk: "Жеке", name_en: "One-on-one", topics: LESSONS_TOPICS },
      { slug: "group", emoji: "👥", name_ru: "В группе", name_kk: "Топта", name_en: "In a group", topics: LESSONS_TOPICS },
    ],
    topicGroups: LESSONS_GROUPS,
  },
  {
    slug: "consultations",
    emoji: "💁‍♀️",
    name_ru: "Консультации",
    name_kk: "Кеңестер",
    name_en: "Consultations",
    subcategories: [],
    topicGroups: CONSULTATIONS_GROUPS,
  },
  {
    slug: "courses",
    emoji: "🎓",
    name_ru: "Курсы",
    name_kk: "Курстар",
    name_en: "Courses",
    subcategories: [],
    topicGroups: COURSES_GROUPS,
  },
  {
    slug: "guides",
    emoji: "📑",
    name_ru: "Гайды",
    name_kk: "Гайдтар",
    name_en: "Guides",
    subcategories: [],
    topicGroups: GUIDES_GROUPS,
  },
  {
    slug: "checklists",
    emoji: "🗒️",
    name_ru: "Чек-листы",
    name_kk: "Чек-листтер",
    name_en: "Checklists",
    subcategories: [],
    topicGroups: CHECKLISTS_GROUPS,
  },
  {
    slug: "templates",
    emoji: "🗂️",
    name_ru: "Шаблоны",
    name_kk: "Үлгілер",
    name_en: "Templates",
    subcategories: [],
    topicGroups: TEMPLATES_GROUPS,
  },
  {
    slug: "books",
    emoji: "📚",
    name_ru: "Книги",
    name_kk: "Кітаптар",
    name_en: "Books",
    subcategories: [
      { slug: "ebooks", emoji: "📱", name_ru: "Электронные", name_kk: "Электронды", name_en: "E-books", topics: BOOKS_TOPICS },
      { slug: "audiobooks", emoji: "🎧", name_ru: "Аудиокниги", name_kk: "Аудиокітаптар", name_en: "Audiobooks", topics: BOOKS_TOPICS },
    ],
    topicGroups: BOOKS_GROUPS,
  },
  {
    slug: "programs",
    emoji: "📋",
    name_ru: "Программы",
    name_kk: "Бағдарламалар",
    name_en: "Programs",
    subcategories: [
      { slug: "workouts", emoji: "🏋️", name_ru: "Тренировки", name_kk: "Жаттығулар", name_en: "Workouts", topics: PROGRAMS_WORKOUT_TOPICS },
      { slug: "nutrition", emoji: "🥗", name_ru: "Питание", name_kk: "Тамақтану", name_en: "Nutrition", topics: PROGRAMS_NUTRITION_TOPICS },
      { slug: "education", emoji: "🎓", name_ru: "Обучение", name_kk: "Оқу", name_en: "Learning", topics: PROGRAMS_EDUCATION_TOPICS },
    ],
    topicGroups: PROGRAMS_GROUPS,
  },
  {
    slug: "memberships",
    emoji: "💳",
    name_ru: "Абонементы",
    name_kk: "Абонементтер",
    name_en: "Memberships",
    subcategories: [],
    topicGroups: MEMBERSHIPS_GROUPS,
  },
  {
    slug: "services",
    emoji: "🎵",
    name_ru: "Сервисы",
    name_kk: "Сервистер",
    name_en: "Services",
    subcategories: [],
    topicGroups: SERVICES_GROUPS,
  },
  {
    slug: "communities",
    emoji: "👥",
    name_ru: "Сообщества",
    name_kk: "Қауымдастықтар",
    name_en: "Communities",
    subcategories: [],
    topicGroups: COMMUNITIES_GROUPS,
  },
  {
    slug: "events",
    emoji: "🎟️",
    name_ru: "События",
    name_kk: "Іс-шаралар",
    name_en: "Events",
    subcategories: [
      { slug: "business", emoji: "💼", name_ru: "Деловые", name_kk: "Іскерлік", name_en: "Business", topics: EVENTS_TOPICS },
      { slug: "educational", emoji: "📖", name_ru: "Обучающие", name_kk: "Оқыту", name_en: "Educational", topics: EVENTS_TOPICS },
      { slug: "entertainment", emoji: "🎮", name_ru: "Развлекательные", name_kk: "Ойын-сауық", name_en: "Entertainment", topics: EVENTS_TOPICS },
      { slug: "sports", emoji: "⚽", name_ru: "Спортивные", name_kk: "Спорттық", name_en: "Sports", topics: EVENTS_TOPICS },
      { slug: "exams", emoji: "📝", name_ru: "Экзамены", name_kk: "Емтихандар", name_en: "Exams", topics: EVENTS_TOPICS },
    ],
    topicGroups: EVENTS_GROUPS,
  },
];

function resolveCategorySlug(categorySlug: string): string {
  if (categorySlug === "online-lessons") return "lessons";
  if (categorySlug === "materials") return "courses";
  if (categorySlug === "subscriptions") return "memberships";
  return categorySlug;
}

export function getCategoryDefinition(categorySlug: string): CategoryDef | undefined {
  const slug = resolveCategorySlug(categorySlug);
  return TAXONOMY_DEFINITIONS.find((c) => c.slug === slug);
}

export function getPresetTopics(categorySlug: string, subcategorySlug?: string): string[] {
  const cat = getCategoryDefinition(categorySlug);
  if (!cat) return [];
  if (subcategorySlug) {
    const sub = cat.subcategories.find((s) => s.slug === subcategorySlug);
    if (sub && sub.topics.length > 0) return sub.topics;
  }
  return flattenGroups(cat.topicGroups);
}

export function getPresetTopicsForCategory(categorySlug: string): string[] {
  return getPresetTopics(categorySlug);
}

export function getTopicGroupsForCategory(categorySlug: string): TopicGroupDef[] {
  return getCategoryDefinition(categorySlug)?.topicGroups ?? [];
}

function groupTitle(group: Pick<TopicGroupDef, "name_ru" | "name_kk" | "name_en">, language: Language): string {
  if (language === "kk") return group.name_kk;
  if (language === "en") return group.name_en;
  return group.name_ru;
}

const OTHER_GROUP: Omit<TopicGroupDef, "topics"> = {
  id: "other",
  name_ru: "Другое",
  name_kk: "Басқа",
  name_en: "Other",
};

export function groupTopicsForCategory<T extends { name: string; normalized_name: string }>(
  categorySlug: string,
  activeTopics: T[],
  language: Language,
): TopicGroupSection<T>[] {
  if (activeTopics.length === 0) return [];
  const defs = getTopicGroupsForCategory(categorySlug);
  const keyToGroup = new Map<string, TopicGroupDef>();
  for (const def of defs) {
    for (const topic of def.topics) {
      keyToGroup.set(normalizeTopicKey(topic), def);
    }
  }

  const buckets = new Map<string, { title: string; items: GroupedTopicItem<T>[] }>();
  for (const def of defs) {
    buckets.set(def.id, { title: groupTitle(def, language), items: [] });
  }
  const otherItems: GroupedTopicItem<T>[] = [];

  for (const item of activeTopics) {
    const norm = normalizeTopicKey(item.normalized_name || item.name);
    const matchedDef = keyToGroup.get(norm);
    const label = localizeTopicLabel(item.name, language);
    if (matchedDef) {
      buckets.get(matchedDef.id)!.items.push({ item, label });
    } else {
      otherItems.push({ item, label });
    }
  }

  const sections: TopicGroupSection<T>[] = [];
  for (const def of defs) {
    const bucket = buckets.get(def.id);
    if (bucket && bucket.items.length > 0) {
      sections.push({ id: def.id, title: bucket.title, items: bucket.items });
    }
  }
  if (otherItems.length > 0) {
    sections.push({ id: OTHER_GROUP.id, title: groupTitle(OTHER_GROUP, language), items: otherItems });
  }
  return sections;
}

export function matchInterestFromSearch(
  query: string,
  categories: Array<{
    slug: string;
    name_ru: string;
    name_kk: string;
    subcategories?: Array<{ slug: string; name_ru: string; name_kk: string }>;
    topics?: Array<{ name: string; normalized_name: string }>;
  }>,
): { categorySlug: string | null; subcategorySlug: string | null; topic: string | null } | null {
  const norm = normalizeTopicKey(query);
  if (norm.length < 2) return null;

  for (const cat of categories) {
    const activeTopics = cat.topics ?? [];
    for (const t of activeTopics) {
      const variants = [
        normalizeTopicKey(t.name),
        normalizeTopicKey(localizeTopicLabel(t.name, "ru").text),
        normalizeTopicKey(localizeTopicLabel(t.name, "kk").text),
        normalizeTopicKey(localizeTopicLabel(t.name, "en").text),
      ];
      if (variants.some((v) => v && v === norm)) {
        return { categorySlug: cat.slug, subcategorySlug: null, topic: t.name };
      }
    }
  }

  for (const def of TAXONOMY_DEFINITIONS) {
    for (const topic of flattenGroups(def.topicGroups)) {
      const variants = [
        normalizeTopicKey(localizeTopicLabel(topic, "ru").text),
        normalizeTopicKey(localizeTopicLabel(topic, "kk").text),
        normalizeTopicKey(localizeTopicLabel(topic, "en").text),
      ];
      if (variants.some((v) => v && v === norm)) {
        return { categorySlug: def.slug, subcategorySlug: null, topic };
      }
    }
  }

  for (const cat of categories) {
    const def = getCategoryDefinition(cat.slug);
    for (const sub of cat.subcategories ?? []) {
      const subDef = def?.subcategories.find((s) => s.slug === sub.slug);
      const variants = [
        normalizeTopicKey(sub.name_ru),
        normalizeTopicKey(sub.name_kk),
        subDef ? normalizeTopicKey(subDef.name_en) : "",
      ];
      if (variants.some((v) => v && v === norm)) {
        return { categorySlug: cat.slug, subcategorySlug: sub.slug, topic: null };
      }
    }
  }

  for (const cat of categories) {
    const def = getCategoryDefinition(cat.slug);
    const variants = [
      normalizeTopicKey(cat.name_ru),
      normalizeTopicKey(cat.name_kk),
      def ? normalizeTopicKey(def.name_en) : "",
    ];
    if (variants.some((v) => v && v === norm)) {
      return { categorySlug: cat.slug, subcategorySlug: null, topic: null };
    }
  }

  return null;
}
