import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/contexts/LanguageContext";

vi.mock("@/contexts/SimpleAuthContext", () => ({ useSimpleAuth: () => ({ profiles: [] }) }));
vi.mock("@/hooks/useProducts", () => ({ useUpdateProduct: () => ({ mutateAsync: vi.fn() }) }));

import ProductVisibilityDialog from "./ProductVisibilityDialog";

afterEach(() => localStorage.clear());

const open = () =>
  render(
    <LanguageProvider>
      <ProductVisibilityDialog product={{ id: "p1", title: "Английский", is_active: true, is_published: false }} onOpenChange={vi.fn()} />
    </LanguageProvider>,
  );

// Ticket (photo of «Выставить продукт»): a teacher is warned about a «ученик», not a «покупатель».
describe("«Выставить продукт» warning", () => {
  it("speaks of a student in a teacher profile", () => {
    localStorage.setItem("language", "ru");
    localStorage.setItem("creator_account_type", "tutor");
    open();
    expect(screen.getByText(/ученик может получить доступ к продукту, в котором пока нет содержимого\./)).toBeVisible();
  });

  it("keeps the buyer in «Курсы и коучинг»", () => {
    localStorage.setItem("language", "ru");
    localStorage.setItem("creator_account_type", "course_creator");
    open();
    expect(screen.getByText(/покупатель может получить доступ к продукту/)).toBeVisible();
  });
});
