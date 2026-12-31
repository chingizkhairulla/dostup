import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { creatorAccountForSchedule } from "../_shared/creatorPush.ts";
import { getServiceKey } from "../_shared/keys.ts";
import { json } from "../_shared/http.ts";
import { isInternalRequest } from "../_shared/internal.ts";
import { pickPersonName, resolveProfileDisplayName, sendNotification } from "../_shared/notifications.ts";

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
    const { type, record } = await req.json();

    if (type !== "INSERT" || !record) {
      return json({ success: true, message: "No action needed" });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = getServiceKey();
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const rescheduleId = String(record.id);
    const productId = record.product_id || null;
    const productTitle = record.product_title || "";
    const oldDate = record.old_date || "";
    const oldTime = record.old_time || "";
    const newDate = record.new_date || "";
    const newTime = record.new_time || "";

    // Student moved the lesson → notify the teacher or seller.
    if (record.rescheduled_by === "student") {
      const profileInfo = await resolveProfileDisplayName(supabase, record.simple_user_id);
      const studentName = pickPersonName(profileInfo.name, profileInfo.nickname);

      const params = {
        name: studentName,
        nickname: profileInfo.nickname,
        product: productTitle,
        oldDate,
        oldTime,
        newDate,
        newTime,
        rescheduleId,
      };

      let teacherId: string | null = null;
      if (record.schedule_id) {
        const { data: schedule } = await supabase
          .from("schedules")
          .select("teacher_id")
          .eq("id", record.schedule_id)
          .maybeSingle();
        teacherId = (schedule?.teacher_id as string | null) ?? null;
      }

      if (teacherId) {
        await sendNotification(supabase, { teacherUserId: teacherId }, {
          kind: "booking_rescheduled",
          productId,
          params,
          url: "/teacher?tab=schedule",
          eventKey: `booking_rescheduled:${rescheduleId}:teacher`,
          data: { rescheduleId },
        });
      } else {
        const creatorAccountId = await creatorAccountForSchedule(supabase, record.schedule_id);
        if (creatorAccountId) {
          await sendNotification(supabase, { creatorAccountId }, {
            kind: "booking_rescheduled",
            productId,
            params,
            url: "/creator?tab=schedule",
            eventKey: `booking_rescheduled:${rescheduleId}:creator`,
            data: { rescheduleId },
          });
        }
      }

      return json({ success: true });
    }

    // Creator/teacher moved the lesson → notify the student.
    const studentUserId = record.simple_user_id;
    if (!studentUserId) {
      return json({ success: true, message: "No student to notify" });
    }

    await sendNotification(supabase, { buyerProfileId: studentUserId }, {
      kind: "booking_rescheduled",
      productId,
      params: {
        product: productTitle,
        oldDate,
        oldTime,
        newDate,
        newTime,
        rescheduleId,
      },
      url: "/dashboard/schedule",
      eventKey: `booking_rescheduled:${rescheduleId}:student`,
      data: { rescheduleId },
    });

    return json({ success: true });
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    console.error("Error in notify-reschedule:", error);
    return json({ error: errorMessage }, 500);
  }
});
