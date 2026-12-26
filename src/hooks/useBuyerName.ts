import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { invokeApi } from "@/lib/sessionApi";

export type BuyerName = { firstName: string; lastName: string };

const key = (profileId: string) => ["buyer-name", profileId] as const;

export function readCachedBuyerName(profileId: string): BuyerName | undefined {
  if (!profileId || typeof window === "undefined") return undefined;
  try {
    const raw = localStorage.getItem(`profile_buyer_name_${profileId}`);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as Partial<BuyerName>;
    return {
      firstName: typeof parsed.firstName === "string" ? parsed.firstName : "",
      lastName: typeof parsed.lastName === "string" ? parsed.lastName : "",
    };
  } catch {
    return undefined;
  }
}

export function writeCachedBuyerName(profileId: string, name: BuyerName) {
  if (!profileId || typeof window === "undefined") return;
  try {
    localStorage.setItem(`profile_buyer_name_${profileId}`, JSON.stringify(name));
  } catch {
    // private mode
  }
}

/** The buyer's first and last name, as kept in the buyer profile (one name for the whole account). */
export function useBuyerName(enabled = true) {
  const queryClient = useQueryClient();
  const profileId = typeof window !== "undefined" ? localStorage.getItem("profile_id") || "" : "";
  const cached = enabled && profileId ? readCachedBuyerName(profileId) : undefined;
  const query = useQuery({
    queryKey: key(profileId),
    enabled: enabled && Boolean(profileId),
    staleTime: 60_000,
    initialData: cached,
    initialDataUpdatedAt: cached ? 0 : undefined,
    queryFn: async (): Promise<BuyerName> => {
      const data = await invokeApi<{ firstName?: string | null; lastName?: string | null }>("manage-profile", {
        action: "get_handle",
        profileId,
        token: localStorage.getItem("creator_token") || "",
      });
      const next = { firstName: data.firstName || "", lastName: data.lastName || "" };
      writeCachedBuyerName(profileId, next);
      return next;
    },
  });
  const remember = useCallback(
    (name: BuyerName) => {
      writeCachedBuyerName(profileId, name);
      queryClient.setQueryData(key(profileId), name);
    },
    [profileId, queryClient],
  );
  return { name: query.data, loaded: !query.isLoading || !enabled || !profileId, remember };
}

/** The grey note under the name fields: which saved part of the profile name an edit replaces. */
export function nameChangeNote(
  saved: BuyerName | undefined,
  firstName: string,
  lastName: string,
): "firstNameWillChange" | "lastNameWillChange" | "fullNameWillChange" | null {
  if (!saved) return null;
  const firstChanged = Boolean(saved.firstName) && firstName.trim() !== saved.firstName;
  const lastChanged = Boolean(saved.lastName) && lastName.trim() !== saved.lastName;
  if (firstChanged && lastChanged) return "fullNameWillChange";
  if (firstChanged) return "firstNameWillChange";
  if (lastChanged) return "lastNameWillChange";
  return null;
}
