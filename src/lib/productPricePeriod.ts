type PriceLanguage = "ru" | "kk" | "en";

export function productPricePeriod(
  language: PriceLanguage,
  interval?: string | null,
  days = 30,
): string {
  const labels = {
    ru: { once: "Разово", "1m": "в месяц", "3m": "каждые 3 месяца", "1y": "в год" },
    kk: { once: "Бір реттік", "1m": "ай сайын", "3m": "әр 3 ай сайын", "1y": "жыл сайын" },
    en: { once: "One-time", "1m": "per month", "3m": "every 3 months", "1y": "per year" },
  };
  if (!interval) return labels[language].once;
  const legacyPeriods: Record<string, string> = { month: "1m", quarter: "3m", year: "1y" };
  const period = legacyPeriods[interval] ?? interval;
  if (period === "1m" || period === "3m" || period === "1y") return labels[language][period];
  const dayCount = period === "7d" ? 7 : period === "14d" ? 14 : days;
  if (language === "kk") return `әр ${dayCount} күн сайын`;
  if (language === "en") return `every ${dayCount} days`;
  return `каждые ${dayCount} дн.`;
}
