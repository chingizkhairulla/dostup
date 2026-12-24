export type VisibilityState = "private" | "published" | "paused";

/**
 * Derives the single visibility state from the two underlying flags.
 * `is_active: false` hides the product entirely (dead link); `is_paused` keeps
 * the link alive but shows the author's message instead of a buy button.
 */
export function visibilityState(product: {
  is_active?: boolean;
  is_published?: boolean;
  is_paused?: boolean;
}): VisibilityState {
  if (product.is_published === false || product.is_active === false) return "private";
  return product.is_paused ? "paused" : "published";
}
