import { invokeApi } from "@/lib/sessionApi";

export async function uploadProfileAvatar(file: File, profileId?: string | null): Promise<string> {
  const token = localStorage.getItem("creator_token") || "";
  const targetProfileId = profileId || localStorage.getItem("profile_id") || "";
  const signed = await invokeApi<{ uploadUrl?: string; publicUrl?: string }>("presigned-upload", {
    purpose: "avatar",
    fileName: file.name,
    fileType: file.type,
    creatorToken: token,
    sessionToken: token,
    profileId: targetProfileId,
  });
  if (!signed.uploadUrl || !signed.publicUrl) throw new Error("sign");
  const put = await fetch(signed.uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": file.type || "image/jpeg" },
    body: file,
  });
  if (!put.ok) throw new Error("upload");
  await invokeApi("manage-profile", {
    action: "set_avatar",
    token,
    profileId: targetProfileId,
    avatarUrl: signed.publicUrl,
  });
  return signed.publicUrl;
}

/** Saves the seller's cover; null removes it. Returns the public link. */
export async function saveProfileCover(file: File | null, profileId: string | null): Promise<string | null> {
  const token = localStorage.getItem("creator_token") || "";
  let storagePath: string | null = null;
  if (file) {
    const signed = await invokeApi<{ uploadUrl: string; storagePath: string }>("presigned-upload", {
      purpose: "profile_cover", fileName: file.name, fileType: file.type, creatorToken: token, sessionToken: token, profileId,
    });
    const put = await fetch(signed.uploadUrl, { method: "PUT", headers: { "Content-Type": file.type }, body: file });
    if (!put.ok) throw new Error("upload");
    storagePath = signed.storagePath;
  }
  const { coverUrl } = await invokeApi<{ coverUrl: string | null }>("manage-profile", {
    action: "set_cover", token, profileId, storagePath,
  });
  return coverUrl;
}

export function invalidateAvatarQueries(queryClient: {
  invalidateQueries: (opts: { queryKey: string[] }) => unknown;
}) {
  void queryClient.invalidateQueries({ queryKey: ["catalog-search"] });
  void queryClient.invalidateQueries({ queryKey: ["catalog-preview"] });
  void queryClient.invalidateQueries({ queryKey: ["catalog-by-ids"] });
  void queryClient.invalidateQueries({ queryKey: ["seller-storefront"] });
  void queryClient.invalidateQueries({ queryKey: ["catalog-taxonomy"] });
  void queryClient.invalidateQueries({ queryKey: ["catalog-products"] });
  void queryClient.invalidateQueries({ queryKey: ["product"] });
}
