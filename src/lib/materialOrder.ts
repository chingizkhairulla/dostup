export type MaterialSortMode = "manual" | "newest" | "oldest";

type OrderedMaterial = { order_index: number; created_at?: string };

export function orderMaterials<T extends OrderedMaterial>(items: T[], mode: MaterialSortMode): T[] {
  return [...items].sort((a, b) => {
    if (mode === "manual") return a.order_index - b.order_index;
    const aTime = a.created_at ? Date.parse(a.created_at) : 0;
    const bTime = b.created_at ? Date.parse(b.created_at) : 0;
    const dateOrder = mode === "newest" ? bTime - aTime : aTime - bTime;
    return dateOrder || a.order_index - b.order_index;
  });
}
