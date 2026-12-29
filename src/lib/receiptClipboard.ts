export const RECEIPT_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
  "application/pdf",
]);

/** Select a receipt format from the representations exposed by the browser clipboard. */
export function supportedReceiptClipboardMime(types: readonly string[]): string | null {
  return types.find((type) => RECEIPT_MIME_TYPES.has(type) || type.startsWith("image/")) ?? null;
}
