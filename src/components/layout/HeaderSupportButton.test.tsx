import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { HeaderSupportButton } from "@/components/layout/HeaderControls";
import { LanguageProvider } from "@/contexts/LanguageContext";

vi.mock("@/contexts/SimpleAuthContext", () => ({
  useSimpleAuth: () => ({ profileType: "buyer", user: { id: "b1", name: "Покупатель" }, profiles: [] }),
}));
vi.mock("@/hooks/useSupportUnread", () => ({ useSupportUnread: () => 0 }));
vi.mock("@/components/SupportChat", () => ({ default: () => <p>чат поддержки</p> }));

const Address = () => <output>{useLocation().search}</output>;

function renderAt(url: string) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <LanguageProvider>
        <MemoryRouter initialEntries={[url]}>
          <HeaderSupportButton />
          <Address />
        </MemoryRouter>
      </LanguageProvider>
    </QueryClientProvider>,
  );
}

describe("HeaderSupportButton", () => {
  it("stays closed until it is pressed", async () => {
    renderAt("/dashboard");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Поддержка" }));

    expect(await screen.findByText("чат поддержки")).toBeInTheDocument();
  });

  it("opens from the error screen link and clears it on close", async () => {
    renderAt("/dashboard?chat=support&prefill=1");
    expect(await screen.findByText("чат поддержки")).toBeInTheDocument();

    await userEvent.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("ignores a link to a chat with a seller", () => {
    renderAt("/dashboard/announcements?chat=seller-1");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
