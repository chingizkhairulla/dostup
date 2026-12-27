export function safeHref(link: string | null | undefined): string | undefined {
  const value = link?.trim();
  if (!value) return undefined;
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(value.replace(/\s/g, ""));
  try {
    const url = new URL(hasScheme ? value : `https://${value.replace(/^\/+/, "")}`);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The group link as it is saved and sent: a full web address. "t.me/group" gets https://;
 * null when the text is not a link.
 */
export function groupLinkHref(link: string | null | undefined): string | null {
  const value = link?.trim() ?? "";
  if (!value || value.length > 500 || /\s/.test(value)) return null;
  const href = safeHref(value);
  return href && new URL(href).hostname.includes(".") ? href : null;
}

export function openLink(link: string | null | undefined) {
  const href = safeHref(link);
  if (href) window.open(href, "_blank", "noopener,noreferrer");
}
