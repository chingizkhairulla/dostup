import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WaitlistSection, type Application } from "./CreatorApplications";

const { invokeApi } = vi.hoisted(() => ({ invokeApi: vi.fn() }));

vi.mock("@/contexts/LanguageContext", () => ({ useLanguage: () => ({ t: (key: string) => key, language: "ru" }) }));
vi.mock("@/lib/sessionApi", () => ({ creatorCreds: () => ({}), invokeApi }));

const application = (status: Application["status"]): Application => ({
  id: "app", product_id: "product", buyer_profile_id: "buyer", status, purchase_id: "purchase",
  applied_at: "2026-12-30T10:00:00Z", pay_until: null, name: "Анна", avatar_url: null,
});

const openCard = (status: Application["status"]) => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <WaitlistSection applications={[application(status)]} />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByText("Анна"));
};

describe("WaitlistSection", () => {
  beforeEach(() => invokeApi.mockReset().mockResolvedValue({ ok: true }));
  afterEach(cleanup);

  it("lets the seller remove a buyer with a payment problem", async () => {
    openCard("payment_issue");
    expect(screen.getByText("confirmPayment")).toBeTruthy();
    fireEvent.click(screen.getByText("waitlistRemove"));
    fireEvent.click(screen.getByText("waitlistRemoveAction"));
    await waitFor(() => expect(invokeApi).toHaveBeenCalledWith("manage-products", expect.objectContaining({ applicationId: "app", decision: "remove" })));
  });

  it("offers removal and payment when payment is closed", () => {
    openCard("closed");
    expect(screen.getByText("waitlistRemove")).toBeTruthy();
    expect(screen.getByText("allowPayment")).toBeTruthy();
  });

  it("does not offer removal while payment is open", () => {
    openCard("allowed");
    expect(screen.queryByText("waitlistRemove")).toBeNull();
    expect(screen.getByText("waitlistClosePayment")).toBeTruthy();
  });
});
