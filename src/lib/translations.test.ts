import { expect, test } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { languageOptions, resolveLanguage, translate, translations } from "./translations";
import { englishTranslations } from "./translations.en";
import { categoryLabel, formatCatalogPrice, subcategoryLabel } from "./catalog";

test("English is selectable and covers the shared translations", () => {
  expect(languageOptions.map(({ code }) => code)).toEqual(["ru", "kk", "en"]);
  expect(resolveLanguage("en")).toBe("en");
  expect(resolveLanguage("unknown")).toBe("ru");
  expect(translate("en", "marketplaceHeadline")).toBe("Buy. Learn. Sell.");
  expect(Object.keys(englishTranslations).sort()).toEqual(Object.keys(translations.ru).sort());
  const parameters = (value: string) => value.match(/\{\w+\}/g)?.sort() ?? [];
  for (const key of Object.keys(englishTranslations) as (keyof typeof englishTranslations)[]) {
    expect(parameters(englishTranslations[key]), key).toEqual(parameters(translations.ru[key]));
  }
});

test("English localizes the catalog taxonomy and recurring prices", () => {
  expect(categoryLabel({ slug: "events", name_ru: "Мероприятия", name_kk: "Іс-шаралар" }, "en")).toBe("Events");
  expect(subcategoryLabel({ slug: "group", name_ru: "Групповые занятия", name_kk: "Топта" }, "en")).toBe("Group lessons");
  expect(formatCatalogPrice({ price: 1000, category_slug: "subscriptions", billing_period: "month" }, "en")).toMatch(/per month$/);
});

// Resolved from the repo root: under jsdom `import.meta.url` is an http url,
// which readFileSync rejects.
function readRepoFile(relativePath: string) {
  return readFileSync(resolve(process.cwd(), relativePath), "utf8");
}

test("seller name field asks for a title with an example", () => {
  expect(translations.ru.sellerNamePlaceholder).toBe("IELTS Coach");
  expect(translations.kk.sellerNamePlaceholder).toBe("IELTS Coach");
  // Ticket: «Имя / Название» in both seller profiles and in settings.
  expect(translations.ru.sellerNameLabel).toBe("Имя / Название");
  expect(translations.kk.sellerNameLabel).toBe("Аты / Атауы");
});

test("add-profile button stays visible and both seller modes stay available", () => {
  const rows = readRepoFile("src/components/layout/ProfileAccountRows.tsx");
  expect(rows.includes("canAddSeller")).toBe(false);
  expect(rows.includes("showProfilesHeading")).toBe(false);
  expect(rows).toMatch(/\{newProfileControl\}/);

  const dialog = readRepoFile("src/components/layout/AddSellerProfileDialog.tsx");
  // «Курсы и коучинг», then «Преподаватель» (ticket: a teacher profile under it).
  expect(dialog).toMatch(/const SELLER_TYPES: ProfileChoice\[\] = \["creator", "tutor"\]/);
  expect(dialog).toMatch(/types=\{availableTypes\}/);

  const switchProfile = readRepoFile("supabase/functions/switch-profile/index.ts");
  expect(switchProfile).toMatch(/createSellerProfile/);
  expect(switchProfile).not.toMatch(
    /target = await findOrCreateProfile\(supabase, authUserId!, createType, displayName\)/,
  );

  const profiles = readRepoFile("supabase/functions/_shared/profiles.ts");
  expect(profiles).toMatch(/export async function createSellerProfile/);
  expect(profiles).not.toMatch(/byAuthType/);

  const migration = readRepoFile(
    "supabase/migrations/20260829180000_allow_multiple_seller_profiles.sql",
  );
  expect(migration).toMatch(/DROP INDEX IF EXISTS public\.profiles_auth_user_id_type_idx/);
  expect(migration).toMatch(/DROP INDEX IF EXISTS public\.creator_accounts_auth_user_id_type_idx/);
  expect(migration).toMatch(/profiles_one_buyer_per_auth_user_idx|Buyer stays unique|покупатель/i);
});

// Customer report: the "All" chip in personal chats read "messagesFilterAll" in every
// language, because its translation had been removed while the chip itself came back.
test("the All chip in personal chats is translated", () => {
  expect(translate("ru", "messagesFilterAll")).toBe("Все");
  expect(translate("kk", "messagesFilterAll")).toBe("Барлығы");
  expect(translate("en", "messagesFilterAll")).toBe("All");
});
