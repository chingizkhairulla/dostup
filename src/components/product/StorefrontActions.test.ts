import { describe, expect, it } from "vitest";
import { storefrontButton, type StorefrontState } from "./StorefrontActions";

const product = { id: "trial-product" };
const state: StorefrontState = {
  trialMode: "lesson",
  trial: "ended",
  trialEndsAt: "2026-12-10T10:00:00Z",
  lessonHeld: true,
  paidActive: false,
  paidBefore: false,
  revoked: false,
  application: null,
  seatsFull: false,
  salesClosed: false,
  canBuy: false,
  payCode: "permission_required",
  canStartTrial: false,
};
const translate = (key: string) => key;

describe("storefront actions in the purchases table", () => {
  it("uses the trial mode from the signed-in buyer's state when catalog data omits it", () => {
    expect(storefrontButton(product, state, false, translate)).toEqual({ type: "apply", waitlist: false });
    expect(storefrontButton(product, {
      ...state, application: { status: "pending", appliedAt: "2026-12-10T10:05:00Z" },
    }, false, translate)).toEqual({ type: "waiting" });
  });

  it("only shows payment for an allowed buyer when the server allows it", () => {
    const application = { status: "allowed" as const, appliedAt: "2026-12-10T10:05:00Z" };
    expect(storefrontButton(product, { ...state, application, canBuy: true }, false, translate)).toEqual({ type: "buy" });
    expect(storefrontButton(product, { ...state, application, salesClosed: true }, false, translate)).toEqual({ type: "no_seats" });
    expect(storefrontButton(product, { ...state, application }, false, translate)).toEqual({ type: "no_seats" });
  });
});
