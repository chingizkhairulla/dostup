import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { predictProductCategory, suggestCustomTopicWithEmoji } from "./aiCategory";
import type { CatalogCategory } from "./catalog";

const fetchMock = vi.fn();
const categories = [
  { id: "c1", slug: "materials", name_ru: "Материалы", subcategories: [] },
] as unknown as CatalogCategory[];

describe("AI category", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    localStorage.setItem("creator_token", "token");
  });

  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("asks our server, not the AI provider", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ categorySlug: "materials" })));

    const result = await predictProductCategory({ title: "Конспект", categories });

    expect(result.categoryId).toBe("c1");
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(["/api/predict-category"]);
  });

  it("uses local rules when the server cannot answer", async () => {
    fetchMock.mockResolvedValue(new Response("{}", { status: 503 }));

    expect(await suggestCustomTopicWithEmoji({ title: "Подготовка к IELTS" })).toBe("📜 IELTS");
  });

  it("does not send requests without a session", async () => {
    localStorage.clear();

    await suggestCustomTopicWithEmoji({ title: "Подготовка к IELTS" });

    expect(fetchMock).not.toHaveBeenCalled();
  });
});
