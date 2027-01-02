import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { creatorAccountForSchedule } from "../_shared/creatorPush.ts";
import { getServiceKey } from "../_shared/keys.ts";
import { lessonReminderText } from "../_shared/notificationTexts.ts";
import type { LocalizedPush } from "../_shared/pushText.ts";
import { json } from "../_shared/http.ts";
import { isInternalRequest } from "../_shared/internal.ts";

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
    console.log("Starting reminder check...");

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
      console.log("No pending reminders found");
      return new Response(
        JSON.stringify({ message: "No pending reminders", processed: 0 }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    console.log(`Found ${reminders.length} reminders to process`);

    // Filter out morning reminders (no longer used)
    const regularReminders = (reminders as Reminder[]).filter(r => r.reminder_type !== "morning");

    // Mark any remaining morning reminders as sent so they don't pile up
    const morningReminders = (reminders as Reminder[]).filter(r => r.reminder_type === "morning");
    if (morningReminders.length > 0) {
      const morningIds = morningReminders.map(r => r.id);
      await supabase.from("booking_reminders").update({ sent_at: new Date().toISOString() }).in("id", morningIds);
      console.log(`Skipped ${morningIds.length} morning reminders (feature removed)`);
    }

    let successCount = 0;
    let failCount = 0;

    // Process regular reminders (24h and 2h)
    for (const reminder of regularReminders) {
      try {
        const forSeller = reminder.target_role === "creator" || reminder.target_role === "teacher";
        const pushSuccess = await sendReminderPush(supabase, reminder, lessonReminderText(reminder, forSeller));

        if (!pushSuccess) {
          failCount++;
          continue;
        }

        await supabase
          .from("booking_reminders")
          .update({ sent_at: new Date().toISOString() })
          .eq("id", reminder.id);

        successCount++;
        console.log(`Sent ${reminder.target_role} ${reminder.reminder_type} reminder ${reminder.id}`);
      } catch (error) {
        console.error(`Exception processing reminder ${reminder.id}:`, error);
        failCount++;
      }
    }

    console.log(`Reminders processed: ${successCount} sent, ${failCount} failed`);

    return new Response(
      JSON.stringify({ message: "Reminders processed", sent: successCount, failed: failCount, total: reminders.length }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    console.error("Error in send-reminders:", error);
    return new Response(
      JSON.stringify({ error: errorMessage }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});

// Send push notification based on target_role
async function sendReminderPush(
  supabase: any,
  reminder: Reminder,
  localized: LocalizedPush,
): Promise<boolean> {
  const data = {
    type: "reminder",
    reminderType: reminder.reminder_type,
    bookingId: reminder.booking_id || ""
  };

  if (reminder.target_role === "creator") {
    // Only the seller who owns the product, by account.
    const { data: booking } = await supabase
      .from("simple_bookings")
      .select("schedule_id")
      .eq("id", reminder.booking_id)
      .maybeSingle();
    const creatorAccountId = await creatorAccountForSchedule(supabase, booking?.schedule_id);
    if (!creatorAccountId) {
      console.log(`No seller account for reminder ${reminder.id}`);
      return false;
    }
    const { error: pushError } = await supabase.functions.invoke("send-push-notification", {
      body: { creatorAccountId, localized, data, targetRole: "creator" }
    });

    if (pushError) {
      console.error(`Error sending creator reminder:`, pushError);
      return false;
    }
    return true;
  } else if (reminder.target_role === "teacher") {
    const { error: pushError } = await supabase.functions.invoke("send-push-notification", {
      body: { userId: reminder.simple_user_id, localized, data, targetRole: "teacher" }
    });
    if (pushError) {
      console.error(`Error sending teacher reminder:`, pushError);
      return false;
    }
    return true;
  } else {
    // Student — existing behavior
    const { error: pushError } = await supabase.functions.invoke("send-push-notification", {
      body: { userId: reminder.simple_user_id, localized, data }
    });
    if (pushError) {
      console.error(`Error sending student reminder ${reminder.id}:`, pushError);
      return false;
    }
    return true;
  }
}
