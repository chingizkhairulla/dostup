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

export function openLink(link: string | null | undefined) {
  const href = safeHref(link);
  if (href) window.open(href, "_blank", "noopener,noreferrer");
}
