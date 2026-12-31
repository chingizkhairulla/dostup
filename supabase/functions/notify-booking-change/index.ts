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
    const { type, record, old_record } = await req.json();

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = getServiceKey();
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    if (type === "INSERT" && record) {
      const bookingId = String(record.id);

      const { data: booking, error: bookingError } = await supabase
        .from("simple_bookings")
        .select(`
          id, buyer_profile_id, simple_user_id,
          time_slot:time_slots(date, start_time),
          schedule:schedules(
            id, title, teacher_id,
            product:products(id, title, creator_account_id)
          ),
          user:simple_users(id, name, phone)
        `)
        .eq("id", bookingId)
        .maybeSingle();

      if (bookingError || !booking) {
        console.error("Failed to fetch booking:", bookingError);
        return json({ error: "Booking not found" }, 404);
      }

      const b = booking as {
        id: string;
        buyer_profile_id: string | null;
        simple_user_id: string | null;
        time_slot: { date: string; start_time: string } | null;
        schedule: { id: string; title: string | null; teacher_id: string | null; product: { id: string; title: string; creator_account_id: string | null } | null } | null;
        user: { id: string; name: string | null } | null;
      };

      const profileInfo = await resolveProfileDisplayName(supabase, b.buyer_profile_id);
      const studentName = pickPersonName(profileInfo.name || b.user?.name, profileInfo.nickname);
      const productId = b.schedule?.product?.id ?? null;
      const productTitle = b.schedule?.product?.title || b.schedule?.title || "";
      const date = b.time_slot?.date || "";
      const time = b.time_slot?.start_time || "";

      const params = {
        name: studentName,
        nickname: profileInfo.nickname,
        product: productTitle,
        date,
        time,
        bookingId,
      };

      if (b.schedule?.teacher_id) {
        await sendNotification(supabase, { teacherUserId: b.schedule.teacher_id }, {
          kind: "booking_created",
          productId,
          params,
          url: "/teacher?tab=schedule",
          eventKey: `booking_created:${bookingId}:teacher`,
          data: { bookingId },
        });
      } else {
        const creatorAccountId = b.schedule?.product?.creator_account_id ??
          await creatorAccountForSchedule(supabase, b.schedule?.id);
        if (creatorAccountId) {
          await sendNotification(supabase, { creatorAccountId }, {
            kind: "booking_created",
            productId,
            params,
            url: "/creator?tab=schedule",
            eventKey: `booking_created:${bookingId}:creator`,
            data: { bookingId },
          });
        }
      }

      return json({ success: true });
    }

    if (type === "DELETE" && old_record) {
      const bookingId = String(old_record.id);

      const { data: cancellation } = await supabase
        .from("booking_cancellations")
        .select("*")
        .eq("booking_id", bookingId)
        .maybeSingle();

      if (!cancellation) {
        return json({ success: true, message: "No cancellation record" });
      }

      const reason = cancellation.cancellation_comment
        ? String(cancellation.cancellation_comment).trim()
        : Array.isArray(cancellation.cancellation_reasons) && cancellation.cancellation_reasons.length > 0
          ? cancellation.cancellation_reasons.join(", ")
          : "";

      const profileInfo = await resolveProfileDisplayName(supabase, cancellation.simple_user_id);
      const studentName = pickPersonName(profileInfo.name || cancellation.user_name, profileInfo.nickname);
      const productId = cancellation.product_id || null;
      const productTitle = cancellation.product_title || "";
      const date = cancellation.slot_date || "";
      const time = cancellation.slot_time || "";

      const params = {
        name: studentName,
        nickname: profileInfo.nickname,
        product: productTitle,
        date,
        time,
        reason,
        bookingId,
        cancellationId: cancellation.id,
      };

      if (cancellation.cancelled_by === "student") {
        let teacherId: string | null = null;
        if (cancellation.schedule_id) {
          const { data: schedule } = await supabase
            .from("schedules")
            .select("teacher_id")
            .eq("id", cancellation.schedule_id)
            .maybeSingle();
          teacherId = (schedule?.teacher_id as string | null) ?? null;
        }

        if (teacherId) {
          await sendNotification(supabase, { teacherUserId: teacherId }, {
            kind: "booking_cancelled",
            productId,
            params,
            url: "/teacher?tab=schedule",
            eventKey: `booking_cancelled:${bookingId}:teacher`,
            data: { bookingId, date, time },
          });
        } else {
          const creatorAccountId = await creatorAccountForSchedule(supabase, cancellation.schedule_id);
          if (creatorAccountId) {
            await sendNotification(supabase, { creatorAccountId }, {
              kind: "booking_cancelled",
              productId,
              params,
              url: "/creator?tab=schedule",
              eventKey: `booking_cancelled:${bookingId}:creator`,
              data: { bookingId, date, time },
            });
          }
        }
      } else if (cancellation.simple_user_id) {
        await sendNotification(supabase, { buyerProfileId: cancellation.simple_user_id }, {
          kind: "booking_cancelled",
          productId,
          params: {
            product: productTitle,
            date,
            time,
            reason,
            bookingId,
            cancellationId: cancellation.id,
          },
          url: "/dashboard/schedule",
          eventKey: `booking_cancelled:${bookingId}:student`,
          data: { bookingId, date, time },
        });
      }

      return json({ success: true });
    }

    return json({ success: true, message: "No action needed" });
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    console.error("Error in notify-booking-change:", error);
    return json({ error: errorMessage }, 500);
  }
});
