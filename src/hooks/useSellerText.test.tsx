import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/contexts/LanguageContext";

const auth = vi.hoisted(() => ({ profiles: [] as { id: string; type: string; accountType?: string }[] }));
vi.mock("@/contexts/SimpleAuthContext", () => ({ useSimpleAuth: () => ({ profiles: auth.profiles }) }));

import { useSellerText } from "./useSellerText";

const textOf = (key: Parameters<ReturnType<typeof useSellerText>>[0]) =>
  renderHook(() => useSellerText(), { wrapper: LanguageProvider }).result.current(key);

afterEach(() => localStorage.clear());

// Ticket: in «Преподаватель» the seller's texts say «ученик»; «Курсы и коучинг» keeps «покупатель».
describe("seller texts by profile mode", () => {
  it("say «ученики» in a teacher profile", () => {
    localStorage.setItem("language", "ru");
    localStorage.setItem("creator_account_type", "tutor");
    expect(textOf("users")).toBe("Ученики");
    expect(textOf("noPaidUsers")).toBe("Пока нет активных учеников");
    expect(textOf("noInactiveUsers")).toBe("Пока нет неактивных учеников");
    expect(textOf("welcomeMessageLabel")).toBe("Авто-сообщение новым ученикам");
    expect(textOf("welcomeMessageHint")).toBe("Придёт каждому новому ученику в личный чат");
    expect(textOf("productFaqHint")).toBe("Добавьте ответы на популярные вопросы ваших учеников.");
    expect(textOf("productHowMany")).toBe("Сколько учеников его получат?");
    expect(textOf("productFreeAccessHint")).toBe("Ученики сразу получат доступ к продукту, без необходимости оплачивать или прикреплять чек");
    expect(textOf("newBuyerToastTitle")).toBe("Новый ученик прикрепил чек");
    expect(textOf("announcementsCreatorEmpty")).toBe("Напишите первое сообщение — его увидят все ученики, купившие этот продукт.");
    expect(textOf("productShareWarning")).toBe(
      "Перед отправкой добавьте необходимые материалы и/или расписание. Иначе после оплаты ученик может получить доступ к продукту, в котором пока нет содержимого.",
    );
  });

  it("keep «покупатели» in a «Курсы и коучинг» profile", () => {
    localStorage.setItem("language", "ru");
    localStorage.setItem("creator_account_type", "course_creator");
    expect(textOf("users")).toBe("Покупатели");
    expect(textOf("productHowMany")).toBe("Сколько людей его получат?");
    expect(textOf("productFaqHint")).toBe("Добавьте ответы на популярные вопросы ваших покупателей.");
    expect(textOf("productFreeAccessHint")).toBe("Покупатели сразу получат доступ к продукту, без необходимости оплачивать или прикреплять чек");
  });

  it("ask «Как они его получат?» in both modes", () => {
    localStorage.setItem("language", "ru");
    for (const mode of ["tutor", "course_creator"]) {
      localStorage.setItem("creator_account_type", mode);
      expect(textOf("productHowGet")).toBe("Как они его получат?");
    }
  });

  it("follow the profile list when the session has no mode stored", () => {
    localStorage.setItem("language", "ru");
    localStorage.setItem("profile_id", "p-tutor");
    auth.profiles = [{ id: "p-tutor", type: "creator", accountType: "tutor" }];
    expect(textOf("users")).toBe("Ученики");
  });
});
