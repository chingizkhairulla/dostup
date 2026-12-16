import { afterEach, describe, expect, it, vi } from "vitest";

async function loadTestAccounts(dev: boolean, supabaseUrl: string) {
  vi.resetModules();
  vi.stubEnv("DEV", dev);
  vi.stubEnv("VITE_SUPABASE_URL", supabaseUrl);
  return import("./testAccounts");
}

describe("test accounts", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("are disabled in production", async () => {
    const accounts = await loadTestAccounts(false, "https://mebomnqdtuqmjjefvgkx.supabase.co");

    expect(accounts.getTestAccountEmail("seller")).toBeNull();
    expect(accounts.getTestAccountEmail("test-buyer@test.dostup.local")).toBeNull();
    expect(accounts.TEST_ACCOUNT_PASSWORD).toBe("");
  });

  it("work on preview", async () => {
    const accounts = await loadTestAccounts(false, "https://wkqyimqbpmzhscuwhode.supabase.co");

    expect(accounts.getTestAccountEmail(" Seller ")).toBe("test-seller@test.dostup.local");
    expect(accounts.TEST_ACCOUNT_PASSWORD).not.toBe("");
  });

  it("work in local development", async () => {
    const accounts = await loadTestAccounts(true, "https://mebomnqdtuqmjjefvgkx.supabase.co");

    expect(accounts.getTestAccountEmail("buyer")).toBe("test-buyer@test.dostup.local");
  });
});
