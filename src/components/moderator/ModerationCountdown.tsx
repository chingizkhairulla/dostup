import { useEffect, useState } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
export default function ModerationCountdown(
  { deadline }: { deadline: string },
) {
  const { language } = useLanguage();
  const copy = {
    ru: { left: "Осталось", hours: "ч", minutes: "мин", until: "До", expired: "Срок истёк. Ожидается повторная проверка" },
    en: { left: "Time left", hours: "h", minutes: "min", until: "Until", expired: "Deadline passed. Awaiting review" },
    kk: { left: "Қалды", hours: "сағ", minutes: "мин", until: "Мерзімі", expired: "Мерзім аяқталды. Қайта тексеру күтілуде" },
  }[language];
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const minutes = Math.max(
    0,
    Math.ceil((new Date(deadline).getTime() - now) / 60_000),
  );
  return (
    <span
      className={minutes
        ? "text-amber-700 dark:text-amber-300"
        : "text-destructive"}
    >
      {minutes
        ? `${copy.left} ${Math.floor(minutes / 60)} ${copy.hours} ${minutes % 60} ${copy.minutes}`
        : copy.expired}
      <span className="block text-xs text-muted-foreground">
        {copy.until} {new Date(deadline).toLocaleString(language, { hourCycle: "h23" })}
      </span>
    </span>
  );
}
