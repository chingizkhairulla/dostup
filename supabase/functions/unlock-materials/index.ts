import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getServiceKey } from "../_shared/keys.ts";
import { json } from "../_shared/http.ts";
import { isInternalRequest } from "../_shared/internal.ts";
import { sendNotification } from "../_shared/notifications.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

let lastRunTimestamp = 0;
const MIN_RUN_INTERVAL_MS = 30000;

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  if (!(await isInternalRequest(req))) return json({ error: "Unauthorized" }, 401);

  try {
    const now = Date.now();
    if (now - lastRunTimestamp < MIN_RUN_INTERVAL_MS) {
      return json({ message: "Skipped (dedup)", unlocked: 0 });
    }
    lastRunTimestamp = now;

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = getServiceKey();
    const supabase = createClient(supabaseUrl, serviceRoleKey);

    const { data: materialsToUnlock, error: fetchError } = await supabase
      .from("materials")
      .select("id, product_id, title")
      .not("available_at", "is", null)
      .lte("available_at", new Date().toISOString());

    if (fetchError) throw fetchError;

    if (!materialsToUnlock || materialsToUnlock.length === 0) {
      return json({ message: "No materials to unlock", unlocked: 0 });
    }

    const materialIds = materialsToUnlock.map((m) => m.id);
    const { error: updateError } = await supabase
      .from("materials")
      .update({ available_at: null })
      .in("id", materialIds)
      .not("available_at", "is", null);

    if (updateError) throw updateError;

    const productIds = [...new Set(materialsToUnlock.map((m) => m.product_id))];
    const { data: products } = await supabase
      .from("products")
      .select("id, title")
      .in("id", productIds);

    const productTitleMap: Record<string, string> = {};
    for (const p of (products ?? []) as { id: string; title: string }[]) {
      productTitleMap[p.id] = p.title;
    }

    const unlockRecords = materialsToUnlock.map((m) => ({
      material_id: m.id,
      product_id: m.product_id,
      material_title: m.title,
      product_title: productTitleMap[m.product_id] || "",
    }));

    const { error: insertError } = await supabase
      .from("material_unlocks")
      .insert(unlockRecords);
    if (insertError) console.error("Error inserting material_unlocks:", insertError);

    for (const productId of productIds) {
      const mats = materialsToUnlock.filter((m) => m.product_id === productId);
      const productTitle = productTitleMap[productId] || "";
      const materialLabel = mats.length === 1 ? mats[0].title : "";

      const { data: purchases } = await supabase
        .from("simple_purchases")
        .select("buyer_profile_id, simple_user_id")
        .eq("product_id", productId)
        .eq("status", "completed");

      const studentIds = [...new Set(
        (purchases ?? [])
          .map((p: { buyer_profile_id: string | null; simple_user_id: string | null }) => p.buyer_profile_id || p.simple_user_id)
          .filter(Boolean) as string[],
      )];

      for (const studentId of studentIds) {
        await sendNotification(supabase, { buyerProfileId: studentId }, {
          kind: "material_unlocked",
          productId,
          params: {
            product: productTitle,
            name: materialLabel,
          },
          url: "/dashboard/materials",
          eventKey: `material_unlocked:${productId}:${mats.map((m) => m.id).sort().join(",")}:${studentId}`,
          data: { productId },
        });
      }
    }

    return json({ message: "Materials unlocked", unlocked: materialsToUnlock.length });
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    console.error("Error in unlock-materials:", error);
    return json({ error: errorMessage }, 500);
  }
});
