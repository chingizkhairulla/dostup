import { describe, expect, it } from "vitest";
import { localized } from "@/lib/notificationText";
import { translate, type Language } from "@/lib/translations";

// The same filling of {params} as LanguageContext's t().
const tIn = (language: Language) => (key: string, params?: Record<string, string | number>) =>
  Object.entries(params ?? {}).reduce((text, [k, v]) => text.replace(`{${k}}`, String(v)), translate(language, key as never) as string);

const row = (kind: string, params: Record<string, string>) => ({
  id: "n1", kind, title: "Новое сообщение", body: "", params, created_at: "2026-12-30T10:00:00Z", read_at: null,
});

// Ticket: «Новое сообщение — {имя или «Поддержка»}: {начало текста}», in the reader's language.
describe("the new message row in the bell", () => {
  it("names the sender", () => {
    const t = tIn("en");
    expect(localized(row("new_message", { name: "Анна Ким", text: "Привет" }) as never, t)).toEqual({
      title: "New message",
      body: "Анна Ким: Привет",
    });
  });

  it("names «Поддержка» in Kazakh and Russian", () => {
    const kk = tIn("kk");
    const ru = tIn("ru");
    expect(localized(row("support_message", { text: "Готово" }) as never, kk)).toEqual({ title: "Жаңа хабарлама", body: "Қолдау: Готово" });
    expect(localized(row("support_message", { text: "Готово" }) as never, ru)).toEqual({ title: "Новое сообщение", body: "Поддержка: Готово" });
  });
});
