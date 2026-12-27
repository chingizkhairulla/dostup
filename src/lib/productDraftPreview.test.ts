import { describe, expect, it } from "vitest";
import { draftToPreviewProduct } from "@/lib/productDraftPreview";
import type { ProductDraftFormData } from "@/components/creator/CreatorProductsTab";
import type { PricingOptionFormItem } from "@/components/creator/CreatorProductsTab";
import type { CatalogCategory } from "@/lib/catalog";
import { emptyTrial } from "@/components/creator/TrialSettings";

function pricingOption(overrides: Partial<PricingOptionFormItem> = {}): PricingOptionFormItem {
  return {
    id: "opt-1",
    paymentType: "one_time",
    price: "10000",
    recurringInterval: "1m",
    recurringCustomDays: 30,
    hasFreeTrial: false,
    trialPreset: "7",
    trialCustomDays: 7,
    kaspiMethods: ["link"], paymentMethod: "link", lastPaymentMethod: "link", kaspiCard: "", bank: "kaspi", bankName: "",
    kaspiLink: "https://kaspi.kz/pay/x",
    kaspiPhone: "",
    ...overrides,
  };
}

function form(overrides: Partial<ProductDraftFormData> = {}): ProductDraftFormData {
  return {
    categoryId: "cat-1",
    subcategoryId: "sub-1",
    topic: "",
    lessonFormat: "",
    eventStartsAt: "",
    capacity: "",
    maxBuyers: "inf",
    trial: emptyTrial(),
    billingPeriod: "",
    title: "SAT Preparation",
    headline: "Интенсив",
    description: "Описание курса",
    price: "10000",
    kaspiLink: "",
    groupLinkEnabled: false,
    telegramLink: "",
    imageUrl: "",
    videoUrl: "",
    media: [],
    faq: [],
    isPaid: true,
    kaspiMethods: ["link"], kaspiCard: "", bank: "kaspi", bankName: "",
    kaspiPhone: "",
    paymentType: "one_time",
    recurringInterval: "1m",
    recurringCustomDays: 30,
    hasFreeTrial: false,
    trialPreset: "7",
    trialCustomDays: 7,
    pricingOptions: [pricingOption()],
    welcomeMessageEnabled: false,
    welcomeMessageText: "",
    welcomeMessageSupported: true,
    ...overrides,
  };
}

const categories: CatalogCategory[] = [
  {
    id: "cat-1",
    slug: "online-lessons",
    name_ru: "Онлайн-уроки",
    name_kk: "Онлайн сабақтар",
    emoji: "📚",
    sort_order: 1,
    product_count: 0,
    subcategories: [],
  } as CatalogCategory,
];

const seller = { displayName: "SAT Academy", handle: "sat-academy", avatarUrl: null };

describe("draftToPreviewProduct", () => {
  it("passes the editable text fields straight through", () => {
    const result = draftToPreviewProduct(form(), categories, seller);

    expect(result.title).toBe("SAT Preparation");
    expect(result.headline).toBeNull();
    expect(result.description).toBe("Описание курса");
  });

  it("resolves the category slug, which the product page uses for subscription copy", () => {
    const result = draftToPreviewProduct(form(), categories, seller);
    expect(result.category_slug).toBe("online-lessons");
  });

  it("attaches the seller identity so the preview shows the real author", () => {
    const result = draftToPreviewProduct(form(), categories, seller);

    expect(result.author_name).toBe("SAT Academy");
    expect(result.seller_handle).toBe("sat-academy");
  });

  it("prefers the local blob url so unsaved media previews before upload", () => {
    const result = draftToPreviewProduct(
      form({
        media: [
          { id: "m1", type: "image", url: "", previewUrl: "blob:local-preview" },
        ],
      }),
      categories,
      seller,
    );

    expect(result.media).toEqual([
      { type: "image", url: "blob:local-preview", objectPosition: undefined },
    ]);
    expect(result.image_url).toBe("blob:local-preview");
  });

  it("drops media entries that have no usable url", () => {
    const result = draftToPreviewProduct(
      form({ media: [{ id: "m1", type: "image", url: "" }] }),
      categories,
      seller,
    );

    expect(result.media).toEqual([]);
  });

  it("drops faq rows where both question and answer are blank", () => {
    const result = draftToPreviewProduct(
      form({
        faq: [
          { question: "  ", answer: "   " },
          { question: " Сколько длится? ", answer: " 3 месяца " },
        ],
      }),
      categories,
      seller,
    );

    expect(result.faq).toEqual([{ question: "Сколько длится?", answer: "3 месяца" }]);
  });

  it("zeroes the price and clears pricing options for a free product", () => {
    const result = draftToPreviewProduct(form({ isPaid: false }), categories, seller);

    expect(result.price).toBe(0);
    expect(result.pricing_options).toEqual([]);
    expect(result.payment_type).toBe("one_time");
    expect(result.has_free_trial).toBe(false);
  });

  it("takes price and kaspi link from the first pricing option", () => {
    const result = draftToPreviewProduct(
      form({
        pricingOptions: [
          pricingOption({ price: "49000", kaspiLink: "https://kaspi.kz/pay/first" }),
          pricingOption({ id: "opt-2", price: "99000" }),
        ],
      }),
      categories,
      seller,
    );

    expect(result.price).toBe(49000);
    expect(result.kaspi_link).toBe("https://kaspi.kz/pay/first");
    expect(result.pricing_options).toHaveLength(2);
  });

  it("uses kaspi_phone instead of kaspi_link when the phone method is selected", () => {
    const result = draftToPreviewProduct(
      form({
        pricingOptions: [
          pricingOption({ kaspiMethods: ["phone"], paymentMethod: "phone", lastPaymentMethod: "phone", kaspiCard: "", bank: "kaspi", bankName: "", kaspiLink: "", kaspiPhone: "+77010000000" }),
        ],
      }),
      categories,
      seller,
    );

    expect(result.kaspi_phone).toBe("+77010000000");
    expect(result.kaspi_link).toBeNull();
  });

  describe("recurring billing", () => {
    it.each([
      ["7d", 7, "7d"],
      ["14d", 14, "14d"],
      ["1m", 30, "month"],
      ["3m", 90, "quarter"],
      ["1y", 365, "year"],
    ])("maps interval %s to %i access days", (interval, days, billingPeriod) => {
      const result = draftToPreviewProduct(
        form({
          pricingOptions: [
            pricingOption({ paymentType: "recurring", recurringInterval: interval }),
          ],
        }),
        categories,
        seller,
      );

      expect(result.access_duration_days).toBe(days);
      expect(result.billing_period).toBe(billingPeriod);
      expect(result.recurring_interval).toBe(interval);
    });

    it("uses the custom day count for a custom interval", () => {
      const result = draftToPreviewProduct(
        form({
          pricingOptions: [
            pricingOption({
              paymentType: "recurring",
              recurringInterval: "custom",
              recurringCustomDays: 45,
            }),
          ],
        }),
        categories,
        seller,
      );

      expect(result.access_duration_days).toBe(45);
    });

    it("leaves access days empty for a one-time purchase", () => {
      const result = draftToPreviewProduct(form(), categories, seller);

      expect(result.access_duration_days).toBeNull();
      expect(result.billing_period).toBeNull();
    });
  });

  describe("free trial", () => {
    it("takes the product's own trial: a period of days or a trial lesson", () => {
      const period = draftToPreviewProduct(
        form({ trial: { ...emptyTrial(), enabled: true, mode: "period", days: 7 } }),
        categories,
        seller,
      );
      expect(period).toMatchObject({ has_free_trial: true, trial_mode: "period", trial_days: 7, trial_button_text: null });

      const lesson = draftToPreviewProduct(
        form({ trial: { ...emptyTrial(), enabled: true, mode: "lesson", texts: { lesson: "Пробный урок", period: "" } } }),
        categories,
        seller,
      );
      expect(lesson).toMatchObject({ has_free_trial: true, trial_mode: "lesson", trial_days: null, trial_button_text: "Пробный урок" });
    });

    it("reports no trial days when the trial is off", () => {
      const result = draftToPreviewProduct(form(), categories, seller);
      expect(result.trial_days).toBeNull();
    });
  });

  it("carries the saved product's pause state when editing an existing product", () => {
    const result = draftToPreviewProduct(form(), categories, seller, {
      id: "real-id",
      slug: "sat-prep",
      is_paused: true,
      paused_message: "Ждите новый поток",
    });

    expect(result.id).toBe("real-id");
    expect(result.slug).toBe("sat-prep");
    expect(result.is_paused).toBe(true);
    expect(result.paused_message).toBe("Ждите новый поток");
  });

  it("falls back to a placeholder id for a product that has never been saved", () => {
    const result = draftToPreviewProduct(form(), categories, seller);

    expect(result.id).toBe("preview");
    expect(result.is_paused).toBe(false);
  });

  it("tolerates a draft with no pricing options at all", () => {
    const result = draftToPreviewProduct(form({ pricingOptions: [] }), categories, seller);

    expect(result.price).toBe(0);
    expect(result.pricing_options).toEqual([]);
  });
});

// Round 3: an empty new product shows labels in place of blanks, so the seller
// sees the shape of the page before filling it in.
describe("placeholders for an empty draft", () => {
  const placeholders = {
    title: "Название продукта",
    headline: "Описание продукта",
    description: "Описание продукта",
  };

  it("fills every empty text field with its placeholder and records which ones", () => {
    const result = draftToPreviewProduct(
      form({ title: "", headline: "", description: "" }),
      categories,
      seller,
      null,
      placeholders,
    );

    expect(result.title).toBe("Название продукта");
    expect(result.headline).toBeNull();
    expect(result.description).toBe("Описание продукта");
    expect(result.preview_placeholders).toEqual(["title", "description"]);
  });

  it("replaces a placeholder as soon as the field has real text", () => {
    const result = draftToPreviewProduct(
      form({ title: "SAT", headline: "", description: "" }),
      categories,
      seller,
      null,
      placeholders,
    );

    expect(result.title).toBe("SAT");
    expect(result.preview_placeholders).toEqual(["description"]);
  });

  it("treats whitespace-only text as empty", () => {
    const result = draftToPreviewProduct(form({ title: "   " }), categories, seller, null, placeholders);

    expect(result.title).toBe("Название продукта");
  });

  it("leaves fields blank and marks nothing when no placeholders are given", () => {
    const result = draftToPreviewProduct(form({ title: "", headline: "" }), categories, seller);

    expect(result.title).toBe("");
    expect(result.headline).toBeNull();
    expect(result.preview_placeholders).toEqual([]);
  });
});

it("does not resurrect a hidden legacy headline when the description is cleared", () => {
  const result=draftToPreviewProduct(form({description:"",headline:"Старое описание"}),categories,seller,null,{title:"Название продукта",headline:"",description:"Описание продукта"});
  expect(result.description).toBe("Описание продукта");
  expect(result.headline).toBeNull();
});
