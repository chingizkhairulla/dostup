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

export function receiptFileFromClipboard(clipboard: DataTransfer | null): File | null {
  const files = [
    ...(clipboard?.files ?? []),
    ...[...(clipboard?.items ?? [])].filter((item) => item.kind === "file").map((item) => item.getAsFile()),
  ].filter((file): file is File => Boolean(file));
  return files.find((file) => supportedReceiptClipboardMime([file.type])) ?? files[0] ?? null;
}

export async function withReceiptType(file: File): Promise<File> {
  if (supportedReceiptClipboardMime([file.type])) return file;
  const start = new TextDecoder().decode(await file.slice(0, 5).arrayBuffer());
  return start === "%PDF-" ? new File([file], file.name, { type: "application/pdf" }) : file;
}
