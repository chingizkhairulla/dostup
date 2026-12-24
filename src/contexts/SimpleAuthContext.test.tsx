import { act, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { SimpleAuthProvider, useSimpleAuth } from "@/contexts/SimpleAuthContext";
import { invokeApi } from "@/lib/sessionApi";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke }, auth: { signOut: vi.fn() } },
}));

const Status = () => {
  const { status, profileType } = useSimpleAuth();
  return <p>{status} {profileType}</p>;
};

const seller = { valid: true, profileId: "s", profileType: "creator", creatorName: "seller", profiles: [] };
let session: Record<string, unknown> = seller;

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("creator_token", "token");
  localStorage.setItem("creator_name", "seller");
  localStorage.setItem("profile_type", "creator");
  session = seller;
  invoke.mockImplementation(async (name: string) => {
    if (name === "validate-creator-session") return { data: session, error: null };
    if (name === "manage-products") {
      return { data: null, error: Object.assign(new Error("401"), { context: Response.json({ error: "Unauthorized" }, { status: 401 }) }) };
    }
    return { data: {}, error: null };
  });
});

const openThenRefuse = async (next: Record<string, unknown>) => {
  render(<SimpleAuthProvider><Status /></SimpleAuthProvider>);
  await screen.findByText("authenticated creator");
  await waitFor(() => expect(invoke).toHaveBeenCalledWith("validate-creator-session", expect.anything()));
  session = next;
  await act(async () => {
    await expect(invokeApi("manage-products", { action: "list" })).rejects.toThrow("Unauthorized");
  });
};

it("signs a blocked seller out after the first refusal", async () => {
  await openThenRefuse({ valid: false });
  await screen.findByText("guest");
  expect(localStorage.getItem("creator_token")).toBeNull();
});

it("opens the buyer profile when the server gives a new session", async () => {
  await openThenRefuse({ valid: true, newToken: "next", profileId: "b", profileType: "buyer", creatorName: "buyer:b", profiles: [] });
  await screen.findByText("authenticated buyer");
  expect(localStorage.getItem("creator_token")).toBe("next");
  expect(localStorage.getItem("creator_name")).toBe("buyer:b");
});
