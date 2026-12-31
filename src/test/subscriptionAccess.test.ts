import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const subscriptionModulePath = ["..", "..", "supabase", "functions", "_shared", "subscription.ts"].join("/");

type SubscriptionModule = {
  isSubscriptionProduct: (supabase: unknown, productId: string) => Promise<boolean>;
  buyerHasProductAccess: (supabase: unknown, buyerProfileId: string, productId: string) => Promise<boolean>;
  buyerProductAccess: (supabase: unknown, buyerProfileId: string, productId?: string) => Promise<Map<string, string>>;
};

async function loadSubscriptionModule(): Promise<SubscriptionModule> {
  return (await import(/* @vite-ignore */ subscriptionModulePath)) as SubscriptionModule;
}

type FakeRow = Record<string, unknown>;

function makeFakeSupabase(tables: Record<string, FakeRow[]>) {
  return {
    from(table: string) {
      const filters: Array<[string, unknown]> = [];
      const execute = () => {
        const rows = (tables[table] ?? []).filter((row) =>
          filters.every(([col, val]) => row[col] === val),
        );
        return rows;
      };
      const builder = {
        select() {
          return builder;
        },
        eq(col: string, val: unknown) {
          filters.push([col, val]);
          return builder;
        },
        async maybeSingle() {
          return { data: execute()[0] ?? null, error: null };
        },
        then<TResult1 = { data: FakeRow[]; error: null }, TResult2 = never>(
          onfulfilled?: ((value: { data: FakeRow[]; error: null }) => TResult1 | PromiseLike<TResult1>) | null,
          onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
        ) {
          return Promise.resolve({ data: execute(), error: null as null }).then(onfulfilled, onrejected);
        },
      };
      return builder;
    },
  };
}

describe("memberships subscription access", () => {
  it("recognizes memberships category and ignores old subscriptions slug", async () => {
    const { isSubscriptionProduct } = await loadSubscriptionModule();
    const db = makeFakeSupabase({
      products: [
        { id: "p-mem", category_id: "c-mem", categories: { slug: "memberships" } },
        { id: "p-old", category_id: "c-old", categories: { slug: "subscriptions" } },
        { id: "p-course", category_id: "c-course", categories: { slug: "courses" } },
      ],
    });
    expect(await isSubscriptionProduct(db, "p-mem")).toBe(true);
    expect(await isSubscriptionProduct(db, "p-old")).toBe(false);
    expect(await isSubscriptionProduct(db, "p-course")).toBe(false);
  });

  it("denies access when membership subscription expired even with completed purchase", async () => {
    const { buyerHasProductAccess, buyerProductAccess } = await loadSubscriptionModule();
    const past = "2020-01-01T00:00:00.000Z";
    const dbActiveExpired = makeFakeSupabase({
      products: [{ id: "p-mem", category_id: "c-mem", categories: { slug: "memberships" } }],
      simple_purchases: [
        {
          product_id: "p-mem",
          buyer_profile_id: "u1",
          status: "completed",
          is_trial: false,
          trial_ends_at: null,
          access_expires_at: null,
        },
      ],
      subscriptions: [
        {
          product_id: "p-mem",
          buyer_profile_id: "u1",
          status: "active",
          current_period_end: past,
        },
      ],
    });

    expect(await buyerHasProductAccess(dbActiveExpired, "u1", "p-mem")).toBe(false);
    expect((await buyerProductAccess(dbActiveExpired, "u1")).has("p-mem")).toBe(false);

    const dbPastDue = makeFakeSupabase({
      products: [{ id: "p-mem", category_id: "c-mem", categories: { slug: "memberships" } }],
      simple_purchases: [
        {
          product_id: "p-mem",
          buyer_profile_id: "u1",
          status: "completed",
          is_trial: false,
          trial_ends_at: null,
          access_expires_at: null,
        },
      ],
      subscriptions: [
        {
          product_id: "p-mem",
          buyer_profile_id: "u1",
          status: "past_due",
          current_period_end: past,
        },
      ],
    });

    expect(await buyerHasProductAccess(dbPastDue, "u1", "p-mem")).toBe(false);
  });

  it("grants full access while membership subscription is active", async () => {
    const { buyerHasProductAccess, buyerProductAccess } = await loadSubscriptionModule();
    const future = "2099-01-01T00:00:00.000Z";
    const db = makeFakeSupabase({
      products: [{ id: "p-mem", category_id: "c-mem", categories: { slug: "memberships" } }],
      simple_purchases: [
        {
          product_id: "p-mem",
          buyer_profile_id: "u1",
          status: "completed",
          is_trial: false,
          trial_ends_at: null,
          access_expires_at: null,
        },
      ],
      subscriptions: [
        {
          product_id: "p-mem",
          buyer_profile_id: "u1",
          status: "active",
          current_period_end: future,
        },
      ],
    });

    expect(await buyerHasProductAccess(db, "u1", "p-mem")).toBe(true);
    expect((await buyerProductAccess(db, "u1")).get("p-mem")).toBe("full");
  });

  it("uses memberships slug in checkout", () => {
    const checkout = readFileSync(resolve(process.cwd(), "supabase/functions/checkout/index.ts"), "utf8");
    expect(checkout).toContain(".eq('slug', 'memberships')");
    expect(checkout).not.toContain(".eq('slug', 'subscriptions')");
  });
});
