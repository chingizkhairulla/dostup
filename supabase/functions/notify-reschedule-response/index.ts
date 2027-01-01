import { json, optionsResponse } from "../_shared/http.ts";
import { serve } from "../_shared/serve.ts";

// Reschedule-response notifications were removed in favour of a single
// "Запись перенесена" notification sent via notify-reschedule.
serve((req) => {
  if (req.method === "OPTIONS") return optionsResponse();
  return json({ success: true, skipped: "deprecated" });
});
