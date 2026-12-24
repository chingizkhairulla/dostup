import { formatPriceTenge, pluralRu } from "@/lib/catalog";

const text = {
  ru: {
    write: "Написать", more: "Другие действия", free: "Бесплатно", contactError: "Не удалось открыть чат",
    ownStorefront: "Это ваш профиль, себе написать нельзя", previewBuy: "В предпросмотре кнопка не работает. Так её увидят покупатели.",
    cover: "Обложка профиля", coverSaved: "Обложка обновлена", coverRemoved: "Обложка удалена", coverError: "Не удалось сохранить обложку",
    pricingOption: "Вариант доступа", trial: (days: number) => `Попробовать бесплатно (${days} дн.)`,
    renewalNotice: (price: string) => `Со следующего продления — ${price}.`,
    priceChange: "Изменение цены", previous: "Было", next: "Станет",
    buyerCount: (count: number) => `У вас ${count} ${pluralRu(count, "активный покупатель", "активных покупателя", "активных покупателей")}.`,
    newBuyers: "Только для новых покупателей", keepPrice: "Старые платят как раньше.",
    existingBuyers: "Для старых покупателей тоже",
    notifyBuyers: (count: number) => `Новая цена начнётся со следующего продления. Уведомление отправим ${count} ${pluralRu(count, "покупателю", "покупателям", "покупателям")}.`,
    oneTimeChange: "Цена изменится только для новых покупателей.",
    freeToPaid: "Продукт станет платным только для новых покупателей. Для старых он останется бесплатным.",
  },
  kk: {
    write: "Жазу", more: "Қосымша әрекеттер", free: "Тегін", contactError: "Чатты ашу мүмкін болмады",
    ownStorefront: "Бұл сіздің профиліңіз, өзіңізге жаза алмайсыз", previewBuy: "Алдын ала қарауда батырма жұмыс істемейді. Сатып алушылар оны осылай көреді.",
    cover: "Профиль мұқабасы", coverSaved: "Мұқаба жаңартылды", coverRemoved: "Мұқаба жойылды", coverError: "Мұқабаны сақтау мүмкін болмады",
    pricingOption: "Қолжетімділік нұсқасы", trial: (days: number) => `Тегін сынап көру (${days} күн)`,
    renewalNotice: (price: string) => `Келесі ұзартудан бастап — ${price}.`,
    priceChange: "Бағаны өзгерту", previous: "Бұрынғы баға", next: "Жаңа баға",
    buyerCount: (count: number) => `Сізде ${count} белсенді сатып алушы бар.`,
    newBuyers: "Тек жаңа сатып алушыларға", keepPrice: "Бұрынғы сатып алушылар ескі бағамен төлейді.",
    existingBuyers: "Бұрынғы сатып алушыларға да",
    notifyBuyers: (count: number) => `Жаңа баға келесі ұзартудан бастап қолданылады. Барлық ${count} сатып алушыға хабарлама жіберіледі.`,
    oneTimeChange: "Баға тек жаңа сатып алушылар үшін өзгереді.",
    freeToPaid: "Өнім тек жаңа сатып алушылар үшін ақылы болады. Бұрынғы сатып алушылар үшін ол тегін қалады.",
  },
  en: {
    write: "Message", more: "More actions", free: "Free", contactError: "Could not open the chat",
    ownStorefront: "This is your own profile", previewBuy: "The button doesn't work in the preview. This is how buyers will see it.",
    cover: "Profile cover", coverSaved: "Cover updated", coverRemoved: "Cover removed", coverError: "Could not save the cover",
    pricingOption: "Access option", trial: (days: number) => `Try for free (${days} days)`,
    renewalNotice: (price: string) => `Starting at the next renewal — ${price}.`,
    priceChange: "Price change", previous: "Was", next: "New price",
    buyerCount: (count: number) => `Active buyers: ${count}.`,
    newBuyers: "New buyers only", keepPrice: "Existing buyers keep their current price.",
    existingBuyers: "Existing buyers too",
    notifyBuyers: (count: number) => `The new price starts at the next renewal. Buyers to be notified: ${count}.`,
    oneTimeChange: "The price will change for new buyers only.",
    freeToPaid: "Only new buyers will pay. Existing buyers will keep their free access.",
  },
};

export const marketplaceText = (language: keyof typeof text) => text[language];

/** A product price for people: «Бесплатно» instead of 0 ₸. */
export const priceOrFree = (price: number, language: keyof typeof text) =>
  Number(price) > 0 ? formatPriceTenge(price) : text[language].free;
