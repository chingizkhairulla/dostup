import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { creatorAccountForSchedule } from "../_shared/creatorPush.ts";
import { getServiceKey } from "../_shared/keys.ts";
import { json } from "../_shared/http.ts";
import { isInternalRequest } from "../_shared/internal.ts";
import { sendNotification } from "../_shared/notifications.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface Reminder {
  id: string;
  booking_id: string | null;
  simple_user_id: string | null;
  reminder_type: string;
  scheduled_at: string;
  product_title: string | null;
  slot_date: string | null;
  slot_time: string | null;
  sent_at: string | null;
  target_role: string;
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  if (!(await isInternalRequest(req))) return json({ error: "Unauthorized" }, 401);

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = getServiceKey();
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const now = new Date().toISOString();
    const { data: reminders, error: remindersError } = await supabase
      .from("booking_reminders")
      .select("*")
      .lte("scheduled_at", now)
      .is("sent_at", null)
      .limit(200);

    if (remindersError) {
      console.error("Error fetching reminders:", remindersError);
      throw remindersError;
    }

    if (!reminders || reminders.length === 0) {
      return json({ message: "No pending reminders", processed: 0 });
    }

    const list = reminders as Reminder[];
    const regularReminders = list.filter((r) => r.reminder_type === "24h" || r.reminder_type === "2h");

    // Mark obsolete morning reminders as sent so they don't pile up.
    const morningIds = list.filter((r) => r.reminder_type === "morning").map((r) => r.id);
    if (morningIds.length > 0) {
      await supabase.from("booking_reminders").update({ sent_at: now }).in("id", morningIds);
    }

    let successCount = 0;
    let failCount = 0;

    for (const reminder of regularReminders) {
      try {
        const sent = await sendReminder(supabase, reminder);
        if (!sent) {
          failCount++;
          continue;
        }
        await supabase
          .from("booking_reminders")
          .update({ sent_at: new Date().toISOString() })
          .eq("id", reminder.id);
        successCount++;
      } catch (error) {
        console.error(`Exception processing reminder ${reminder.id}:`, error);
        failCount++;
      }
    }

    return json({ message: "Reminders processed", sent: successCount, failed: failCount, total: reminders.length });
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    console.error("Error in send-reminders:", error);
    return json({ error: errorMessage }, 500);
  }
});

async function sendReminder(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  reminder: Reminder,
): Promise<boolean> {
  const kind = reminder.reminder_type === "24h" ? "booking_tomorrow" : "booking_in_2h";
  const eventKey = `reminder:${reminder.id}`;
  const params = {
    product: reminder.product_title || "",
    date: reminder.slot_date || "",
    time: reminder.slot_time || "",
    bookingId: reminder.booking_id || "",
  };
  const data = {
    reminderType: reminder.reminder_type,
    bookingId: reminder.booking_id || "",
  };

  let productId: string | null = null;
  let scheduleId: string | null = null;
  if (reminder.booking_id) {
    const { data: booking } = await supabase
      .from("simple_bookings")
      .select("schedule_id, schedule:schedules(product_id)")
      .eq("id", reminder.booking_id)
      .maybeSingle();
    scheduleId = booking?.schedule_id ?? null;
    productId = booking?.schedule?.product_id ?? null;
  }

  if (reminder.target_role === "creator") {
    const creatorAccountId = await creatorAccountForSchedule(supabase, scheduleId);
    if (!creatorAccountId) {
      console.log(`No seller account for reminder ${reminder.id}`);
      return false;
    }
    const res = await sendNotification(supabase, { creatorAccountId }, {
      kind,
      productId,
      params,
      url: "/creator?tab=schedule",
      eventKey,
      data,
    });
    return res.ok;
  }

  if (reminder.target_role === "teacher") {
    if (!reminder.simple_user_id) return false;
    const res = await sendNotification(supabase, { teacherUserId: reminder.simple_user_id }, {
      kind,
      productId,
      params,
      url: "/teacher?tab=schedule",
      eventKey,
      data,
    });
    return res.ok;
  }

  if (!reminder.simple_user_id) return false;
  const res = await sendNotification(supabase, { buyerProfileId: reminder.simple_user_id }, {
    kind,
    productId,
    params,
    url: "/dashboard/schedule",
    eventKey,
    data,
  });
  return res.ok;
}
