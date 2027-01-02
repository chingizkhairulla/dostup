import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/contexts/LanguageContext";

const auth = vi.hoisted(() => ({
  profileType: "creator",
  profiles: [{ id: "p-tutor", type: "creator", displayName: "Анна", accountType: "tutor" }],
}));
vi.mock("@/contexts/SimpleAuthContext", () => ({ useSimpleAuth: () => auth }));
vi.mock("@/components/layout/ProfileAccountRows", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/layout/ProfileAccountRows")>()),
  useProfileAccountActions: () => ({ profiles: auth.profiles, runSwitch: vi.fn(), createSeller: vi.fn() }),
}));

import BuyerAccountSheet from "./BuyerAccountSheet";

const Harness = () => {
  const [open, setOpen] = useState(true);
  return (
    <MemoryRouter>
      <LanguageProvider>
        <BuyerAccountSheet open={open} onOpenChange={setOpen} />
      </LanguageProvider>
    </MemoryRouter>
  );
};

afterEach(() => localStorage.clear());

// Found on the preview of PR #105 (phone width).
describe("the profiles sheet of a teacher", () => {
  it("gets out of the way of the role picker, so «Преподаватель» is not covered", async () => {
    localStorage.setItem("language", "ru");
    localStorage.setItem("creator_account_type", "tutor");
    localStorage.setItem("profile_id", "p-tutor");
    render(<Harness />);
    await userEvent.click(screen.getByText("Создать новый"));
    expect(screen.queryByText("Профили")).toBeNull();
    expect(screen.getByRole("heading", { name: "Выбрать роль" })).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: /Преподаватель/ }));
    expect(screen.getByLabelText("Имя / Название")).toBeVisible();
  });

  it("calls the section «Ученики» in «Все разделы»", async () => {
    localStorage.setItem("language", "ru");
    localStorage.setItem("creator_account_type", "tutor");
    localStorage.setItem("profile_id", "p-tutor");
    render(<Harness />);
    await userEvent.click(screen.getByText("Все разделы"));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Ученики")).toBeVisible();
    expect(within(dialog).queryByText("Покупатели")).toBeNull();
  });
});
