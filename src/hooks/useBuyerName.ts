import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { invokeApi } from "@/lib/sessionApi";

export type BuyerName = { firstName: string; lastName: string };

const key = (profileId: string) => ["buyer-name", profileId] as const;

/** The buyer's first and last name, as kept in the buyer profile (one name for the whole account). */
export function useBuyerName(enabled = true) {
  const queryClient = useQueryClient();
  const profileId = typeof window !== "undefined" ? localStorage.getItem("profile_id") || "" : "";
  const query = useQuery({
    queryKey: key(profileId),
    enabled: enabled && Boolean(profileId),
    staleTime: 60_000,
    queryFn: async (): Promise<BuyerName> => {
      const data = await invokeApi<{ firstName?: string | null; lastName?: string | null }>("manage-profile", {
        action: "get_handle",
        profileId,
        token: localStorage.getItem("creator_token") || "",
      });
      return { firstName: data.firstName || "", lastName: data.lastName || "" };
    },
  });
  const remember = useCallback(
    (name: BuyerName) => queryClient.setQueryData(key(profileId), name),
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
