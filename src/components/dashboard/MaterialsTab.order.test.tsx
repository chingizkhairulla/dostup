import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/contexts/LanguageContext";

const product = { id: "p1", title: "Python" };
vi.mock("@/hooks/useSimplePurchases", () => ({
  useSimpleMaterials: () => ({
    data: [
      { id: "m-file", product_id: "p1", type: "file", title: "Конспект.pdf", file_url: "https://files.example/konspekt.pdf", parent_id: null, sort_order: 1 },
      { id: "m-text", product_id: "p1", type: "text", title: "Памятка", content: "Текст", parent_id: null, sort_order: 2 },
    ],
    isLoading: false,
  }),
  useSimplePurchases: () => ({ data: [{ id: "pur", product }], isLoading: false }),
}));
vi.mock("@/contexts/SimpleAuthContext", () => ({ useSimpleAuth: () => ({ user: { id: "buyer" } }) }));
vi.mock("@/hooks/useMaterialBookmarks", () => ({
  useMaterialBookmarks: () => ({ data: [] }),
  useToggleBookmark: () => ({ mutate: vi.fn() }),
  indexBookmarks: () => new Map(),
}));
vi.mock("@/components/creator/ProductSwitcher", () => ({ default: () => null }));

import MaterialsTab from "./MaterialsTab";

// Ticket: on a buyer's material, «Скачать» / «Скопировать» come first, then the star.
describe("a buyer's material card", () => {
  const actionsOf = (title: string) => {
    // The card is the Card around the material's open button (titled with its name).
    const card = screen.getByTitle(title).closest(".rounded-lg")!;
    return [...card.querySelectorAll("a[aria-label], button[aria-label], button[title]")]
      .map((el) => el.getAttribute("aria-label") ?? el.getAttribute("title"))
      .filter((label): label is string => !!label && label !== title);
  };

  it.each([
    ["Конспект.pdf", "Скачать"],
    ["Памятка", "Копировать"],
  ])("%s: %s, then the star", (title, action) => {
    render(<LanguageProvider><MaterialsTab /></LanguageProvider>);
    const labels = actionsOf(title);
    const actionAt = labels.indexOf(action);
    const starAt = labels.findIndex((label) => label === "Пометить" || label === "Снять пометку");
    expect(actionAt).toBeGreaterThanOrEqual(0);
    expect(starAt).toBeGreaterThan(actionAt);
  });
});
