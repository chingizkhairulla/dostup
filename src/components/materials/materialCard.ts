import { isMaterialFile } from "@/lib/materialStorage";

export const materialActionClass = "inline-flex h-8 w-8 min-h-0 shrink-0 items-center justify-center rounded-md text-foreground transition-colors hover:bg-primary/10 hover:text-primary active:bg-primary active:text-primary-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40";

export function materialCardTitle(material: { type: string; title: string; content?: string | null }) {
  return material.title?.trim() || (material.type === "text" ? material.content?.trim() : "") || "";
}

export function isDownloadableMaterial(material: { type: string; file_url?: string | null }) {
  return isMaterialFile(material.type) && (material.type !== "video" ||
    !/(?:youtube\.com|youtu\.be|vimeo\.com)\//i.test(material.file_url ?? ""));
}

export function downloadMaterialFiles<T extends { id: string; parent_id?: string | null; type: string; file_url?: string | null }>(
  materials: T[], folderId: string, urlFor: (material: T) => string | null,
  canEnterFolder: (material: T) => boolean = () => true,
) {
  const children = new Map<string, T[]>();
  for (const material of materials) {
    if (!material.parent_id) continue;
    const items = children.get(material.parent_id) ?? [];
    items.push(material);
    children.set(material.parent_id, items);
  }
  const visited = new Set<string>();
  const walk = (id: string): string[] => {
    if (visited.has(id)) return [];
    visited.add(id);
    return (children.get(id) ?? []).flatMap((material) => {
      if (material.type === "folder") return canEnterFolder(material) ? walk(material.id) : [];
      const url = isDownloadableMaterial(material) && urlFor(material);
      return url ? [url] : [];
    });
  };
  return walk(folderId);
}

export async function startMaterialDownloads(urls: string[]) {
  for (const url of urls) {
    const link = document.createElement("a");
    link.href = url;
    link.download = "";
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
    if (urls.length > 1) await new Promise((resolve) => setTimeout(resolve, 350));
  }
}
