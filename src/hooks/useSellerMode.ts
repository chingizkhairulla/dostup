import { useSimpleAuth } from "@/contexts/SimpleAuthContext";
import { sellerModeOf, type SellerMode } from "@/lib/sellerModeClient";

/**
 * The mode of the profile in use: its session's account type, else the profile list's entry.
 * Re-reads on every profile switch (the profile list is replaced then).
 */
export function useSellerMode(): SellerMode {
  const { profiles } = useSimpleAuth();
  let stored: string | null = null;
  let profileId: string | null = null;
  try {
    stored = localStorage.getItem("creator_account_type");
    profileId = localStorage.getItem("profile_id");
  } catch {
    // private mode
  }
  return sellerModeOf(stored ?? profiles.find((profile) => profile.id === profileId)?.accountType ?? null);
}
