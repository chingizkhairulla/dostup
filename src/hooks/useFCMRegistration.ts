import { useEffect, useState } from "react";
import { onForegroundMessage, pushSupported, registerPushToken } from "@/lib/firebase";
import { useLanguage } from "@/contexts/LanguageContext";

interface UseFCMRegistrationOptions {
  userId?: string;
  userRole: "creator" | "student" | "teacher" | "moderator";
  enabled?: boolean;
}

/**
 * Keeps this device registered for the signed-in person's pushes. It never asks for permission
 * by itself: browsers ignore a request that is not from a tap. The "Включить уведомления" button
 * (PushPermissionCard) asks.
 */
export const useFCMRegistration = ({ userId, userRole, enabled = true }: UseFCMRegistrationOptions) => {
  const [isRegistered, setIsRegistered] = useState(false);
  const { language } = useLanguage();

  useEffect(() => {
    if (!enabled || !userId || !pushSupported() || Notification.permission !== "granted") return;
    // Re-register on every open: the token can change, and the device may belong to someone else now.
    const timeout = setTimeout(() => {
      void registerPushToken(userId, userRole).then(setIsRegistered);
    }, 2000);
    return () => clearTimeout(timeout);
  }, [enabled, userId, userRole, language]);

  // Foreground messages are shown by the service worker; nothing to do here.
  useEffect(() => {
    if (!isRegistered) return;
    return onForegroundMessage(() => {});
  }, [isRegistered]);

  return { isRegistered };
};
