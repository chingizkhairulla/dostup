import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { AppNotificationCard, type AppNotification } from "./AppNotificationsList";

const makeNotification = (params: Record<string, string | number>): AppNotification => ({
  id: "n-1",
  product_id: null,
  kind: "buyer_deleted",
  title: "fallback title",
  body: "fallback body",
  params,
  created_at: new Date().toISOString(),
});

describe("AppNotificationCard buyer_deleted", () => {
  it.each([
    {
      lang: "ru",
      title: "Покупатель Асель Ж. удалил(а) профиль",
      body: "Будущие уроки отменены",
    },
    {
      lang: "kk",
      title: "Сатып алушы Асель Ж. профилін жойды",
      body: "Болашақ сабақтар тоқтатылды",
    },
    {
      lang: "en",
      title: "Buyer Асель Ж. deleted their profile",
      body: "Upcoming lessons were cancelled",
    },
  ])("renders localized title and body in $lang when lessons were cancelled", ({ lang, title, body }) => {
    localStorage.setItem("language", lang);
    render(
      <LanguageProvider>
        <AppNotificationCard item={makeNotification({ name: "Асель Ж.", lessonsCancelled: 1 })} />
      </LanguageProvider>,
    );
    expect(screen.getByText(title)).toBeInTheDocument();
    expect(screen.getByText(body)).toBeInTheDocument();
  });

  it.each([
    {
      lang: "ru",
      title: "Покупатель @asel_k удалил(а) профиль",
      hiddenBody: "Будущие уроки отменены",
    },
    {
      lang: "kk",
      title: "Сатып алушы @asel_k профилін жойды",
      hiddenBody: "Болашақ сабақтар тоқтатылды",
    },
    {
      lang: "en",
      title: "Buyer @asel_k deleted their profile",
      hiddenBody: "Upcoming lessons were cancelled",
    },
  ])("renders localized title without body in $lang when there were no future lessons", ({ lang, title, hiddenBody }) => {
    localStorage.setItem("language", lang);
    render(
      <LanguageProvider>
        <AppNotificationCard item={makeNotification({ name: "@asel_k" })} />
      </LanguageProvider>,
    );
    expect(screen.getByText(title)).toBeInTheDocument();
    expect(screen.queryByText(hiddenBody)).not.toBeInTheDocument();
    expect(screen.queryByText("fallback body")).not.toBeInTheDocument();
  });
});
