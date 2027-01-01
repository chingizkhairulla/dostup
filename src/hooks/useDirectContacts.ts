import { useQuery } from "@tanstack/react-query";
import { creatorCreds, invokeApi, studentCreds } from "@/lib/sessionApi";

export type DirectSide = "creator" | "buyer";

export interface DirectContact {
  /** Buyer profile id for a seller, creator account id for a buyer. */
  peer_id: string;
  name: string;
  avatar_url: string | null;
  product_ids: string[];
  /** Has at least one product they can still open. */
  active: boolean;
  /** Seller side: the product whose storefront this person opened the chat from, if any. */
  origin_product_id?: string | null;
  last_message_at: string | null;
  last_message_preview: string | null;
  unread: number;
}

export const directCreds = (side: DirectSide) =>
  side === "creator" ? { as: "creator", ...creatorCreds() } : { as: "buyer", ...studentCreds() };

export const directApi = <T,>(side: DirectSide, body: Record<string, unknown>) =>
  invokeApi<T>("direct-messages", { ...directCreds(side), ...body });

/** Per profile: the menu keeps this list loaded, so switching profiles must not show the old one. */
export const directContactsKey = (side: DirectSide) => ["direct-contacts", side, localStorage.getItem("profile_id") || ""];

/** Seller's buyers or buyer's sellers, with the last message and unread count per chat. */
export function useDirectContacts(side: DirectSide, enabled = true, refetchInterval = 20_000) {
  return useQuery({
    queryKey: directContactsKey(side),
    queryFn: async () => (await directApi<{ contacts: DirectContact[] }>(side, { action: "list_contacts" })).contacts ?? [],
    enabled,
    refetchInterval,
  });
}
