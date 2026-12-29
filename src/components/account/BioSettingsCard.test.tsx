import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const invokeApi = vi.fn();
vi.mock("@/lib/sessionApi", () => ({
  invokeApi: (...args: unknown[]) => invokeApi(...args),
  creatorCreds: () => ({}),
}));

const toastSuccess = vi.fn();
const toastError = vi.fn();
vi.mock("sonner", () => ({
  toast: {
    success: (...args: unknown[]) => toastSuccess(...args),
    error: (...args: unknown[]) => toastError(...args),
  },
}));

import BioSettingsCard from "@/components/account/BioSettingsCard";
import { LanguageProvider } from "@/contexts/LanguageContext";

function renderCard() {
  return render(
    <LanguageProvider>
      <BioSettingsCard />
    </LanguageProvider>,
  );
}

beforeEach(() => {
  invokeApi.mockReset();
  toastSuccess.mockReset();
  toastError.mockReset();
  invokeApi.mockResolvedValue({ bio: "" });
});

describe("BioSettingsCard", () => {
  it("does not show the public note or save button", () => {
    renderCard();

    expect(screen.queryByTestId("bio-public-note")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Сохранить|Save/ })).not.toBeInTheDocument();
  });

  it("loads the saved description", async () => {
    invokeApi.mockResolvedValue({ bio: "Мы готовим к SAT" });
    renderCard();

    await waitFor(() => {
      expect(screen.getByRole("textbox")).toHaveValue("Мы готовим к SAT");
    });
  });

  it("does not show a character counter", async () => {
    invokeApi.mockResolvedValue({ bio: "abc" });
    renderCard();

    await waitFor(() => {
      expect(screen.getByRole("textbox")).toHaveValue("abc");
    });

    expect(screen.queryByText(/\d+\s*\/\s*500/)).not.toBeInTheDocument();
  });

  it("refuses to accept more than the limit", async () => {
    const user = userEvent.setup();
    renderCard();
    await waitFor(() => expect(screen.getByRole("textbox")).toBeEnabled());

    const textbox = screen.getByRole("textbox") as HTMLTextAreaElement;
    await user.click(textbox);
    await user.paste("x".repeat(600));

    expect(textbox.value).toHaveLength(500);
    expect(textbox).toHaveAttribute("maxlength", "500");
  });

  // AC 31: the seller can change their public description.
  it("auto-saves the description through the profile endpoint on blur", async () => {
    const user = userEvent.setup();
    renderCard();
    await waitFor(() => expect(screen.getByRole("textbox")).toBeEnabled());

    await user.type(screen.getByRole("textbox"), "Готовим к SAT");
    await user.tab();

    await waitFor(() => {
      expect(invokeApi).toHaveBeenCalledWith(
        "manage-profile",
        expect.objectContaining({ action: "set_bio", bio: "Готовим к SAT" }),
      );
    });
  });

  it("reports a failed save instead of pretending it worked", async () => {
    const user = userEvent.setup();
    renderCard();
    await waitFor(() => expect(screen.getByRole("textbox")).toBeEnabled());

    await user.type(screen.getByRole("textbox"), "Готовим");
    invokeApi.mockRejectedValueOnce(new Error("bio_too_long"));
    await user.tab();

    await waitFor(() => {
      expect(toastError).toHaveBeenCalled();
    });
    expect(toastSuccess).not.toHaveBeenCalled();
  });
});

it("loads and auto-saves the selected seller profile instead of the first profile", async () => {
  localStorage.setItem("profile_id", "seller-profile-2");
  renderCard();
  await waitFor(() => expect(screen.getByRole("textbox")).toBeEnabled());
  expect(invokeApi).toHaveBeenCalledWith("manage-profile", expect.objectContaining({action:"get_handle",profileId:"seller-profile-2"}));
  const user=userEvent.setup();
  await user.type(screen.getByRole("textbox"), "Описание второго продавца");
  await user.tab();
  await waitFor(() => expect(invokeApi).toHaveBeenCalledWith("manage-profile",expect.objectContaining({action:"set_bio",profileId:"seller-profile-2",bio:"Описание второго продавца"})));
});
