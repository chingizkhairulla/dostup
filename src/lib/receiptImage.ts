/** Largest receipt the server and the storage bucket accept. */
export const RECEIPT_MAX_BYTES = 20 * 1024 * 1024;

const SHRINK_FROM_BYTES = 2 * 1024 * 1024;
const MAX_SIDE = 2400;
const SERVER_IMAGE_TYPES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif"]);

/** Normalize clipboard image formats and shrink large phone photos before upload. */
export async function shrinkReceiptImage(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  const needsConversion = !SERVER_IMAGE_TYPES.has(file.type);
  if (!needsConversion && (file.type === "image/gif" || file.size <= SHRINK_FROM_BYTES)) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    if (!blob || (!needsConversion && blob.size >= file.size)) return file;
    const name = file.name.replace(/\.[^.]+$/, "") + ".jpg";
    return new File([blob], name, { type: "image/jpeg" });
  } catch {
    return file;
  }
}
