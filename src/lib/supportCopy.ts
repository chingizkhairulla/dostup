import type { Language } from "./translations";

// В истории хранятся оригиналы уведомлений. Переводим только известные шаблоны,
// оставляя пояснение модератора и срок без изменений.
export function supportCopy(text: string, language: Language): string {
  if (language === "ru" || !text) return text;
  const en = language === "en";
  if (text === "Здравствуйте! Вижу ваше сообщение. Я вернусь к вам, как только освобожусь") {
    return en
      ? "Hello! I see your message. I’ll get back to you as soon as I’m available"
      : "Сәлеметсіз бе! Хабарламаңызды көрдім. Қолым босаған бойда сізге жауап беремін";
  }
  if (text === "Вы прошли проверку. Нарушений не обнаружено. Ограничения сняты") {
    return en
      ? "You passed the review. No violations were found. Restrictions have been lifted"
      : "Тексеруден өттіңіз. Ереже бұзушылық анықталмады. Шектеулер алынды";
  }
  const correction = "Обнаружены нарушения. Пожалуйста исправьте их в течении 3 суток";
  if (text.startsWith(correction)) {
    const heading = en
      ? "Violations were found. Please correct them within 3 days"
      : "Ереже бұзушылықтар анықталды. Оларды 3 тәулік ішінде түзетіңіз";
    return heading + text.slice(correction.length).replace(
      /\nСрок: (.+?)\. После исправления напишите в техподдержку\.$/,
      en ? "\nDeadline: $1. Contact support once you’ve made the changes."
        : "\nМерзімі: $1. Түзеткеннен кейін қолдау қызметіне жазыңыз.",
    );
  }
  const received = text.match(/^На ваш профиль поступила жалоба: «([^»]+)»\. На время проверки .*аккаунт будет заблокирован\.$/);
  if (!received) return text;
  const reasons: Record<string, [string, string]> = {
    "Другая": ["Other", "Басқа"],
    "Продукт не соответствует описанию": ["Product does not match its description", "Өнім сипаттамасына сай емес"],
    "Неприемлемый контент": ["Inappropriate content", "Орынсыз мазмұн"],
    "Выдаёт себя за другого человека": ["Impersonation", "Өзін басқа адам ретінде көрсету"],
  };
  const reason = reasons[received[1]]?.[en ? 0 : 1] ?? received[1];
  return en
    ? `Your profile was reported for “${reason}”. Temporary restrictions apply during the review. If no violation is found, the restrictions will be lifted and you’ll be notified. If a violation is confirmed, you’ll be notified that you have 72 hours to fix it. Otherwise, your account will be blocked.`
    : `Профиліңізге «${reason}» деген шағым түсті. Тексеру кезінде профиліңізге уақытша шектеулер қойылды. Ереже бұзушылық расталмаса, шектеулер алынып, сізге хабарлама келеді. Расталса, оны 72 сағат ішінде түзету керектігі туралы хабарлама келеді. Әйтпесе аккаунтыңыз бұғатталады.`;
}
