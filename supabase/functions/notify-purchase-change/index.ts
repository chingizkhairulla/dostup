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

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  if (!(await isInternalRequest(req))) return json({ error: "Unauthorized" }, 401);

  try {
    const { type, record, old_record } = await req.json();

    if (type === "UPDATE" && record && old_record) {
      if (old_record.status === "pending" && record.status === "completed") {
        const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
        const supabaseServiceKey = getServiceKey();
        const supabase = createClient(supabaseUrl, supabaseServiceKey);

        const purchaseId = String(record.id);
        const studentUserId = record.buyer_profile_id || record.simple_user_id;
        if (!studentUserId) return json({ success: true, skipped: "no_recipient" });

        const { data: purchase } = await supabase
          .from("simple_purchases")
          .select("id, product_id, product:products(id, title)")
          .eq("id", purchaseId)
          .maybeSingle();

        const product = (purchase as { product?: { id?: string; title?: string } | null } | null)?.product;

        await sendNotification(supabase, { buyerProfileId: studentUserId }, {
          kind: "access_opened",
          productId: product?.id ?? record.product_id ?? null,
          params: {
            product: product?.title || "",
            purchaseId,
          },
          url: "/dashboard",
          eventKey: `access_opened:${purchaseId}`,
          data: { purchaseId },
        });
      }
    }

    return json({ success: true, message: "Processed" });
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    console.error("Error in notify-purchase-change:", error);
    return json({ error: errorMessage }, 500);
  }
});
