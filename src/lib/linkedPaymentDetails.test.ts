import { describe, expect, it } from "vitest";
import {
  needsLinkedPaymentDetails,
  selectLinkedPaymentDetails,
  type LinkedPaymentMethod,
} from "../../supabase/functions/_shared/paymentFields";

const seller = "seller";
const method = (fields: Partial<LinkedPaymentMethod> & Pick<LinkedPaymentMethod, "id" | "type" | "value">): LinkedPaymentMethod => ({
  profile_id: seller,
  bank: null,
  bank_name: null,
  sort_order: 0,
  ...fields,
});

describe("linked product payment details", () => {
  it("uses the seller's configured order and keeps displayed bank details consistent", () => {
    const fields = selectLinkedPaymentDetails([
      method({ id: "foreign", type: "link", value: "https://other.example/pay", profile_id: "other" }),
      method({ id: "later", type: "link", value: "https://example.com/later", sort_order: 9 }),
      method({ id: "first", type: "link", value: "https://example.com/pay", sort_order: 2 }),
      method({ id: "phone", type: "phone", value: "7000000000", bank: "halyk" }),
      method({ id: "card-other", type: "card", value: "0000000000000000", bank: "kaspi", sort_order: 3 }),
      method({ id: "card", type: "card", value: "1111111111111111", bank: "halyk", sort_order: 4 }),
    ], seller);

    expect(fields).toEqual({
      kaspi_link: "https://example.com/pay",
      kaspi_phone: "7000000000",
      kaspi_card: "1111111111111111",
      bank: "halyk",
      bank_name: null,
    });
  });

  it("preserves configured tariffs, free products and paused products without looking up linked methods", () => {
    const product = { id: "product", creator_account_id: seller, price: 500 };
    const products = [
      { ...product, pricing_options: [{ price: 500, kaspi_link: "https://example.com/pay" }] },
      { ...product, price: 0 },
      { ...product, is_paused: true },
    ];
    expect(products.filter(needsLinkedPaymentDetails)).toEqual([]);
    expect(needsLinkedPaymentDetails(product)).toBe(true);
  });
});
