/** Matches DB `display_name_usable_for_handle` email-local heuristic. */
export function looksLikeEmailLocal(displayName: string): boolean {
  const name = displayName.trim();
  if (!name) return true;
  if (name.includes("@")) return true;
  return /^[A-Za-z0-9._%+-]*\.[A-Za-z0-9._%+-]+$/.test(name);
}

export function needsDisplayNamePrompt(
  displayName: string | null | undefined,
  _email?: string | null | undefined,
): boolean {
  return !(displayName ?? "").trim();
}

export function isDisplayNameValid(value: string): boolean {
  return value.trim().length >= 2;
}

export function initialsFrom(name: string) {
  const clean = (name || "").replace(/^buyer:/, "").trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (!parts.length) return "П";
  return parts.slice(0, 2).map((part) => part[0]?.toUpperCase() || "").join("");
}
