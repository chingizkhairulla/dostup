import { useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useSimpleAuth } from "@/contexts/SimpleAuthContext";

/**
 * Handles deep-links from push notifications that include `?push_profile=<id>`.
 * Automatically switches to the recipient profile if another profile is active,
 * then strips the internal query param and lands on the target page.
 */
export default function PushNavigationHandler() {
  const location = useLocation();
  const navigate = useNavigate();
  const { status, switchProfile, profiles } = useSimpleAuth();
  const switchingRef = useRef<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const targetProfileId = params.get("push_profile");
    if (!targetProfileId) {
      switchingRef.current = null;
      return;
    }

    if (status === "loading") return;

    params.delete("push_profile");
    const cleanSearch = params.toString();
    const cleanUrl = `${location.pathname}${cleanSearch ? `?${cleanSearch}` : ""}`;

    const activeProfileId = localStorage.getItem("profile_id");
    if (status !== "authenticated" || activeProfileId === targetProfileId) {
      navigate(cleanUrl, { replace: true });
      return;
    }

    if (switchingRef.current === targetProfileId) return;
    switchingRef.current = targetProfileId;

    // Only attempt switch if the profile belongs to the current account (or profiles list isn't hydrated yet).
    if (profiles.length > 0 && !profiles.some((p) => p.id === targetProfileId)) {
      navigate(cleanUrl, { replace: true });
      return;
    }

    void switchProfile({ profileId: targetProfileId }).then((result) => {
      if ("error" in result) {
        navigate(cleanUrl, { replace: true });
        return;
      }
      navigate(cleanUrl, { replace: true });
    });
  }, [location.pathname, location.search, navigate, profiles, status, switchProfile]);

  return null;
}
