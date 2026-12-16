const PREVIEW_SUPABASE_URL = "https://wkqyimqbpmzhscuwhode.supabase.co";

const testLoginEnabled =
  import.meta.env.DEV || import.meta.env.VITE_SUPABASE_URL === PREVIEW_SUPABASE_URL;

export const TEST_ACCOUNT_MAP: Record<string, string> = testLoginEnabled ? {
  seller: "test-seller@test.dostup.local",
  testseller: "test-seller@test.dostup.local",
  "test-seller": "test-seller@test.dostup.local",
  "test-seller@test.dostup.local": "test-seller@test.dostup.local",
  "продавец": "test-seller@test.dostup.local",
  "автор": "test-seller@test.dostup.local",

  buyer: "test-buyer@test.dostup.local",
  testbuyer: "test-buyer@test.dostup.local",
  "test-buyer": "test-buyer@test.dostup.local",
  "test-buyer@test.dostup.local": "test-buyer@test.dostup.local",
  "покупатель": "test-buyer@test.dostup.local",
  "ученик": "test-buyer@test.dostup.local",
} : {};

export const TEST_ACCOUNT_PASSWORD = testLoginEnabled ? "test123456" : "";

export function getTestAccountEmail(identifier: string): string | null {
  const normalized = identifier.trim().toLowerCase();
  return TEST_ACCOUNT_MAP[normalized] || null;
}
