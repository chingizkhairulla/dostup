import { describe, expect, it } from "vitest";
import { messageNotice, messagePreview } from "../../supabase/functions/_shared/messageNotice";
import { newBuyerText, waitingBuyersText } from "../../supabase/functions/_shared/sellerPushText";

// Ticket: everyone gets «Новое сообщение — {имя или «Поддержка»}: {начало текста}».
describe("the new message notification", () => {
  it("names the sender and starts the text", () => {
    const n = messageNotice({ name: "Анна Ким" }, "Здравствуйте! Когда урок?");
    expect(n.kind).toBe("new_message");
    expect(n.title).toBe("Новое сообщение");
    expect(n.body).toBe("Анна Ким: Здравствуйте! Когда урок?");
    expect(n.params).toEqual({ name: "Анна Ким", text: "Здравствуйте! Когда урок?" });
    expect(n.localized.kk.title).toBe("Жаңа хабарлама");
    expect(n.localized.en).toEqual({ title: "New message", body: "Анна Ким: Здравствуйте! Когда урок?" });
  });

  it("comes from «Поддержка» in every language", () => {
    const n = messageNotice("support", "Мы проверили оплату");
    expect(n.kind).toBe("support_message");
    expect(n.body).toBe("Поддержка: Мы проверили оплату");
    expect(n.localized.kk.body).toBe("Қолдау: Мы проверили оплату");
    expect(n.localized.en.body).toBe("Support: Мы проверили оплату");
  });

  it("shows only the start of a long text, on one line, ending with «…»", () => {
    const long = "Первая строка\n\n" + "слово ".repeat(40);
    const preview = messagePreview(long);
    expect(preview.length).toBeLessThanOrEqual(100);
    expect(preview.endsWith("…")).toBe(true);
    expect(preview).not.toContain("\n");
    expect(messagePreview("  коротко  ")).toBe("коротко");
  });

  it("reads as the text alone when the sender has no name", () => {
    expect(messageNotice({ name: "" }, "Привет").body).toBe("Привет");
  });
});

// Ticket: the teacher's first notification is «Новая покупка! / Новый ученик прикрепил чек — {продукт}».
describe("seller push about a receipt", () => {
  it("tells a teacher about a new student and the product", () => {
    expect(newBuyerText({ tutor: true, product: "Английский A1" }).ru).toEqual({
      title: "Новая покупка!",
      body: "Новый ученик прикрепил чек — Английский A1",
    });
    expect(waitingBuyersText(1, true).ru.title).toBe("Ученик всё ещё ждёт доступ");
  });

  it("keeps the «Курсы и коучинг» texts", () => {
    expect(newBuyerText().ru.title).toBe("Новый покупатель ждёт доступ");
    expect(waitingBuyersText(1).ru.title).toBe("Покупатель всё ещё ждёт доступ");
    expect(waitingBuyersText(3, true).ru.title).toBe("Всё ещё ждут доступ: 3");
  });
});
