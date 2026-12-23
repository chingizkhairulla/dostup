import { initializeApp, getApps, FirebaseApp } from "firebase/app";
import { getMessaging, getToken, onMessage, Messaging, isSupported } from "firebase/messaging";
import { supabase } from "@/integrations/supabase/client";

const firebaseConfig = {
  apiKey: "AIzaSyBU7eLriaqnhOIDrd7O4wQmCAwqEqj-kZ4",
  authDomain: "dostup-5f5aa.firebaseapp.com",
  projectId: "dostup-5f5aa",
  storageBucket: "dostup-5f5aa.firebasestorage.app",
  messagingSenderId: "201015831480",
  appId: "1:201015831480:web:59116187a7c3375e2afd4d"
};

const VAPID_KEY = "BFPPEVA2rgBeT4WdKVfws4l1sPCFCHgXkttngeNAuVi9Br7hi7wYa1baxLQPq2l9x8PLM3SIllXN8CBWcNidmzA";

let app: FirebaseApp | null = null;
let messaging: Messaging | null = null;

/**
 * Initialize Firebase app and messaging
 */
export const initializeFirebaseMessaging = async (): Promise<Messaging | null> => {
  try {
    // Check if messaging is supported
    const supported = await isSupported();
    if (!supported) {
      console.log("Firebase Messaging is not supported in this browser");
      return null;
    }

    // Initialize Firebase app if not already initialized
    if (!getApps().length) {
      app = initializeApp(firebaseConfig);
    } else {
      app = getApps()[0];
    }

    messaging = getMessaging(app);
    return messaging;
  } catch (error) {
    console.error("Error initializing Firebase Messaging:", error);
    return null;
  }
};

const STORED_TOKEN_KEY = "fcm_token";

type PushRole = "creator" | "student" | "teacher" | "moderator";

/** Whether this browser can show web push at all (iPhone: only from the Home Screen app). */
export const pushSupported = (): boolean =>
  typeof window !== "undefined" && "Notification" in window && "serviceWorker" in navigator && "PushManager" in window;

/**
 * Get FCM token for push notifications. Asks for permission only when `ask` is set: browsers
 * (iPhone always, Chrome often) ignore a permission request that does not come from a tap.
 */
export const getFCMToken = async (ask = false): Promise<string | null> => {
  try {
    if (!pushSupported()) return null;
    if (Notification.permission !== "granted") {
      if (!ask || Notification.permission === "denied") return null;
      const permission = await Notification.requestPermission();
      if (permission !== "granted") return null;
    }

    if (!messaging) {
      messaging = await initializeFirebaseMessaging();
      if (!messaging) return null;
    }

    // Register service worker at separate scope to avoid conflict with PWA SW
    const registration = await navigator.serviceWorker.register("/firebase-messaging-sw.js", {
      scope: "/firebase-cloud-messaging-push-scope",
      updateViaCache: "none",
    });

    const token = await getToken(messaging, {
      vapidKey: VAPID_KEY,
      serviceWorkerRegistration: registration,
    });
    return token || null;
  } catch (error) {
    console.error("Error getting FCM token:", error);
    return null;
  }
};

/** The signed-in session, so the server knows whose device this is. */
const sessionBody = (userId: string, userRole: PushRole): Record<string, string> => {
  const body: Record<string, string> = { userId, userRole };
  if (userRole === "creator") {
    body.creatorToken = localStorage.getItem("creator_token") || "";
    body.creatorName = localStorage.getItem("creator_name") || "";
  } else if (userRole === "moderator") {
    body.creatorToken = localStorage.getItem("moderator_token") || userId;
  } else {
    body.sessionToken = localStorage.getItem("creator_token") || localStorage.getItem("simple_session_token") || "";
  }
  return body;
};

/**
 * Register this device for pushes to the signed-in person. With `ask`, the browser asks for
 * permission first (call it from a tap); without it, only an already allowed device registers.
 */
export const registerPushToken = async (
  userId: string,
  userRole: PushRole,
  ask = false,
): Promise<boolean> => {
  try {
    const fcmToken = await getFCMToken(ask);
    if (!fcmToken) return false;

    const { error } = await supabase.functions.invoke("manage-push-token", {
      body: {
        action: "register",
        ...sessionBody(userId, userRole),
        fcmToken,
        deviceInfo: navigator.userAgent.substring(0, 100),
        language: localStorage.getItem("language") || "ru",
      },
    });
    if (error) {
      console.error("Error registering push token:", error);
      return false;
    }
    localStorage.setItem(STORED_TOKEN_KEY, fcmToken);
    return true;
  } catch (error) {
    console.error("Error in registerPushToken:", error);
    return false;
  }
};

/** Stop pushes to this device only (on sign-out). Other people and devices are untouched. */
export const unregisterPushToken = async (_userId?: string): Promise<boolean> => {
  const fcmToken = localStorage.getItem(STORED_TOKEN_KEY);
  if (!fcmToken) return true;
  try {
    const { error } = await supabase.functions.invoke("manage-push-token", {
      body: { action: "unregister", fcmToken },
    });
    if (error) {
      console.error("Error unregistering push token:", error);
      return false;
    }
    localStorage.removeItem(STORED_TOKEN_KEY);
    return true;
  } catch (error) {
    console.error("Error in unregisterPushToken:", error);
    return false;
  }
};

/**
 * Set up foreground message handler
 */
export const onForegroundMessage = (
  callback: (payload: { title?: string; body?: string; data?: Record<string, string> }) => void
) => {
  if (!messaging) {
    console.log("Messaging not initialized for foreground handler");
    return () => {};
  }

  return onMessage(messaging, (payload) => {
    console.log("Foreground message received:", payload);
    callback({
      title: payload.data?.title || payload.notification?.title,
      body: payload.data?.body || payload.notification?.body,
      data: payload.data
    });
  });
};

/**
 * Send push notification via edge function
 * @param userPhone - Target user's phone/identifier
 * @param title - Notification title
 * @param body - Notification body
 * @param data - Optional data payload
 * @param targetRole - Optional: filter by user role ('creator' | 'student' | 'teacher')
 */
export const sendPushNotification = async (
  userId: string,
  title: string,
  body: string,
  data?: Record<string, string>,
  targetRole?: "creator" | "student" | "teacher"
): Promise<boolean> => {
  try {
    const { error } = await supabase.functions.invoke("send-push-notification", {
      body: {
        userId,
        title,
        body,
        data,
        targetRole
      }
    });

    if (error) {
      console.error("Error sending push notification:", error);
      return false;
    }

    console.log("Push notification sent successfully");
    return true;
  } catch (error) {
    console.error("Error in sendPushNotification:", error);
    return false;
  }
};
