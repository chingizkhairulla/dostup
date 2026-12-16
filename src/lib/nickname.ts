// Same rules as public.nickname_is_valid in the DB (the DB is the final check).
export const NICKNAME_MAX = 30;

export type NicknameError = "nicknameChars" | "nicknameShort" | "nicknameDots";

export function nicknameError(nickname: string): NicknameError | null {
  if (!/^[a-z0-9._]*$/.test(nickname)) return "nicknameChars";
  if (nickname.length < 3) return "nicknameShort";
  if (/^[._]|[._]$|[._]{2}/.test(nickname)) return "nicknameDots";
  return null;
}

/** "Асель  Жумабаева" → "Асель Ж."; one word stays whole. */
export function shortPersonName(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) return words[0] ?? "";
  return `${words[0]} ${words[words.length - 1].charAt(0)}.`;
}

/** Letter for the round badge: name first, then nickname. */
export const buyerInitial = (name?: string | null, nickname?: string | null) =>
  ((name || "").trim() || nickname || "?").charAt(0).toUpperCase();
