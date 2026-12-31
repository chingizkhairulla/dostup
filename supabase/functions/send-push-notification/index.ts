import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getServiceKey, isServiceRequest } from "../_shared/keys.ts";
import { parseLocalizedPush, toLanguage } from "../_shared/pushText.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// Cache for OAuth access token
let cachedAccessToken: { token: string; expiresAt: number } | null = null;

// Short-window in-memory deduplication cache
const sentNotifications = new Map<string, number>();
const DEDUP_WINDOW_MS = 60000;

function getNotificationKey(identifier: string, title: string, data?: Record<string, string>): string {
  if (data?.eventKey) return `${identifier}:event:${data.eventKey}`;
  if (data?.notificationId) return `${identifier}:notif:${data.notificationId}`;
  const bookingId = data?.bookingId || "";
  const purchaseId = data?.purchaseId || "";
  const productId = data?.productId || "";
  const messageId = data?.messageId || "";
  const topicId = data?.topicId || "";
  const reportId = data?.reportId || "";
  const type = data?.type || "";
  return `${identifier}:${type}:${bookingId}:${purchaseId}:${productId}:${messageId}:${topicId}:${reportId}:${title}`;
}

function isDuplicate(key: string): boolean {
  const lastSent = sentNotifications.get(key);
  return Boolean(lastSent && Date.now() - lastSent < DEDUP_WINDOW_MS);
}

function markAsSent(key: string): void {
  sentNotifications.set(key, Date.now());
  if (sentNotifications.size > 200) {
    const now = Date.now();
    for (const [k, v] of sentNotifications.entries()) {
      if (now - v > DEDUP_WINDOW_MS) {
        sentNotifications.delete(k);
      }
    }
  }
}

async function getAccessToken(): Promise<string> {
  if (cachedAccessToken && Date.now() < cachedAccessToken.expiresAt - 60000) {
    return cachedAccessToken.token;
  }

  const clientEmail = Deno.env.get("FCM_CLIENT_EMAIL");
  const privateKey = Deno.env.get("FCM_PRIVATE_KEY");

  if (!clientEmail || !privateKey) {
    throw new Error("FCM credentials not configured");
  }

  const parsedPrivateKey = privateKey.replace(/\\n/g, "\n");
  const header = { alg: "RS256", typ: "JWT" };
  const now = Math.floor(Date.now() / 1000);
  const claim = {
    iss: clientEmail,
    scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  };

  const base64urlEncode = (obj: object) =>
    btoa(JSON.stringify(obj)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

  const signatureInput = `${base64urlEncode(header)}.${base64urlEncode(claim)}`;
  const encoder = new TextEncoder();
  const signatureInputBytes = encoder.encode(signatureInput);

  const pemContents = parsedPrivateKey
    .replace("-----BEGIN PRIVATE KEY-----", "")
    .replace("-----END PRIVATE KEY-----", "")
    .replace(/\s/g, "");

  const binaryKey = Uint8Array.from(atob(pemContents), (c) => c.charCodeAt(0));
  const cryptoKey = await crypto.subtle.importKey(
    "pkcs8",
    binaryKey,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );

  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", cryptoKey, signatureInputBytes);
  const signatureBase64 = btoa(String.fromCharCode(...new Uint8Array(signature)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

  const jwt = `${signatureInput}.${signatureBase64}`;

  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${jwt}`,
  });

  if (!tokenResponse.ok) {
    const errorText = await tokenResponse.text();
    console.error("Token exchange failed:", errorText);
    throw new Error(`Failed to get access token: ${tokenResponse.status}`);
  }

  const tokenData = await tokenResponse.json();
  cachedAccessToken = {
    token: tokenData.access_token,
    expiresAt: Date.now() + tokenData.expires_in * 1000,
  };

  return tokenData.access_token;
}

async function sendFCMNotification(
  fcmToken: string,
  title: string,
  body: string,
  data?: Record<string, string>,
): Promise<{ success: boolean; error?: string }> {
  const projectId = Deno.env.get("FCM_PROJECT_ID");
  if (!projectId) {
    return { success: false, error: "FCM project ID not configured" };
  }

  try {
    const accessToken = await getAccessToken();

    // Ensure all data values are strings (FCM v1 requirement).
    const stringData: Record<string, string> = { title, body };
    if (data) {
      for (const [k, v] of Object.entries(data)) {
        if (v !== undefined && v !== null) stringData[k] = String(v);
      }
    }

    const message = {
      message: {
        token: fcmToken,
        data: stringData,
        webpush: {
          fcm_options: { link: "/" },
        },
      },
    };

    const response = await fetch(
      `https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(message),
      },
    );

    if (!response.ok) {
      const errorData = await response.json();
      console.error("FCM send error:", errorData);

      if (
        errorData.error?.code === 404 ||
        errorData.error?.details?.some((d: { errorCode?: string }) =>
          d.errorCode === "UNREGISTERED" || d.errorCode === "INVALID_ARGUMENT"
        )
      ) {
        return { success: false, error: "INVALID_TOKEN" };
      }

      return { success: false, error: errorData.error?.message || "FCM send failed" };
    }

    const result = await response.json();
    console.log("FCM send success:", result.name);
    return { success: true };
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    console.error("FCM send exception:", error);
    return { success: false, error: errorMessage };
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const serviceRoleKey = getServiceKey();

    if (!isServiceRequest(req)) {
      console.warn("Unauthorized call to send-push-notification: missing service_role key");
      return new Response(
        JSON.stringify({ error: "Unauthorized" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const { authUserId, userId, creatorAccountId, data, targetRole, accountLanguage, ...payload } = await req.json();
    const localized = parseLocalizedPush(payload.localized);
    const fallbackTitle = localized?.ru.title ?? payload.title;
    const fallbackBody = localized?.ru.body ?? payload.body ?? "";

    if (!fallbackTitle) {
      return new Response(
        JSON.stringify({ error: "Missing required field: title" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    if (targetRole === "creator" && !creatorAccountId && !authUserId) {
      console.warn("Creator push without creatorAccountId skipped");
      return new Response(
        JSON.stringify({ message: "No seller account given", sent: 0 }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }
    if (!authUserId && !userId && !creatorAccountId && targetRole !== "moderator") {
      return new Response(
        JSON.stringify({ error: "Missing recipient identifier" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const identifier = authUserId
      ? `auth:${authUserId}`
      : creatorAccountId
        ? `creator:${creatorAccountId}`
        : userId || `role:${targetRole || "unknown"}`;

    const dedupKey = getNotificationKey(identifier, fallbackTitle, data);
    if (isDuplicate(dedupKey)) {
      console.log(`Duplicate notification blocked: ${dedupKey}`);
      return new Response(
        JSON.stringify({ message: "Duplicate notification blocked", sent: 0 }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }
    markAsSent(dedupKey);

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabase = createClient(supabaseUrl, serviceRoleKey);

    let tokens: { id: string; fcm_token: string; language?: string | null }[] = [];

    if (authUserId) {
      // Deliver to ALL devices where this person is signed in, across ALL of their profiles.
      const { data: rows, error } = await supabase
        .from("push_tokens")
        .select("id, fcm_token, language")
        .eq("auth_user_id", authUserId);
      if (error) {
        console.error("Error fetching tokens by auth_user_id:", error);
        return new Response(
          JSON.stringify({ error: "Failed to fetch tokens" }),
          { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }
      tokens = rows ?? [];

      // Also include any legacy token bound only to the profile/account (not yet backfilled with auth_user_id).
      if (creatorAccountId) {
        const { data: extra } = await supabase
          .from("push_tokens")
          .select("id, fcm_token, language")
          .eq("creator_account_id", creatorAccountId)
          .is("auth_user_id", null);
        if (extra?.length) tokens = [...tokens, ...extra];
      }
      if (userId) {
        const { data: extra } = await supabase
          .from("push_tokens")
          .select("id, fcm_token, language")
          .eq("user_id", userId)
          .is("auth_user_id", null);
        if (extra?.length) tokens = [...tokens, ...extra];
      }
    } else {
      let query = supabase.from("push_tokens").select("id, fcm_token, language");
      if (creatorAccountId) {
        query = query.eq("creator_account_id", creatorAccountId).eq("user_role", "creator");
      } else if (userId) {
        query = query.eq("user_id", userId);
        if (targetRole) query = query.eq("user_role", targetRole);
      } else {
        query = query.is("user_id", null).eq("user_role", "moderator");
      }
      const { data: rows, error } = await query;
      if (error) {
        console.error("Error fetching tokens:", error);
        return new Response(
          JSON.stringify({ error: "Failed to fetch tokens" }),
          { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }
      tokens = rows ?? [];
    }

    // Deduplicate by fcm_token so a device never gets two copies of the same push.
    const seen = new Set<string>();
    tokens = tokens.filter((t) => {
      if (!t.fcm_token || seen.has(t.fcm_token)) return false;
      seen.add(t.fcm_token);
      return true;
    });

    if (tokens.length === 0) {
      console.log(`No push tokens found for ${identifier}`);
      return new Response(
        JSON.stringify({ message: "No tokens registered", sent: 0 }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // Resolve account-level language if passed or available in account_preferences.
    let resolvedAccountLang = accountLanguage ? toLanguage(accountLanguage) : null;
    if (!resolvedAccountLang && authUserId) {
      const { data: pref } = await supabase
        .from("account_preferences")
        .select("language")
        .eq("auth_user_id", authUserId)
        .maybeSingle();
      if (pref?.language) resolvedAccountLang = toLanguage(pref.language);
    }

    const results = await Promise.all(
      tokens.map(async (tokenRecord) => {
        const lang = resolvedAccountLang ?? toLanguage(tokenRecord.language);
        const text = localized?.[lang] ?? { title: fallbackTitle, body: fallbackBody };
        const result = await sendFCMNotification(tokenRecord.fcm_token, text.title, text.body, data);

        if (!result.success && result.error === "INVALID_TOKEN") {
          console.log(`Removing invalid token: ${tokenRecord.id}`);
          await supabase.from("push_tokens").delete().eq("id", tokenRecord.id);
        }

        return result;
      }),
    );

    const successCount = results.filter((r) => r.success).length;
    console.log(`Push notifications sent: ${successCount}/${tokens.length} to ${identifier}`);

    return new Response(
      JSON.stringify({
        message: "Notifications processed",
        sent: successCount,
        total: tokens.length,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    console.error("Error in send-push-notification:", error);
    return new Response(
      JSON.stringify({ error: errorMessage }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
