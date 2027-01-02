import type { ProfileChoice, ProfileType } from "@/lib/creatorAuth";

/** «Курсы и коучинг», «Преподаватель» or a school: how a seller profile reads and works. */
export type SellerMode = "courses" | "tutor" | "school";

export function sellerModeOf(accountType: string | null | undefined): SellerMode {
  if (accountType === "tutor") return "tutor";
  if (accountType === "online_school") return "school";
  return "courses";
}

/**
 * «Преподаватель» is a seller profile like «Курсы и коучинг» on the server; it only asks for the
 * teacher mode of its seller account.
 */
export function createProfileRequest(choice: ProfileChoice | undefined): { createType: ProfileType | undefined; sellerMode?: "tutor" } {
  return choice === "tutor" ? { createType: "creator", sellerMode: "tutor" } : { createType: choice };
}
