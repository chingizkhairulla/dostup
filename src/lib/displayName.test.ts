import { describe, expect, it } from "vitest";
import { needsDisplayNamePrompt } from "@/lib/displayName";

describe("needsDisplayNamePrompt", () => {
  it("returns false for names matching email local part, containing @, or containing dots", () => {
    expect(needsDisplayNamePrompt("ivan", "ivan@mail.com")).toBe(false);
    expect(needsDisplayNamePrompt("IVAN", "ivan@mail.com")).toBe(false);
    expect(needsDisplayNamePrompt("studio@pro", "owner@mail.com")).toBe(false);
    expect(needsDisplayNamePrompt("ivan.petrov", "other@mail.com")).toBe(false);
    expect(needsDisplayNamePrompt("IELTS Coach", "coach@mail.com")).toBe(false);
  });

  it("returns true only when display name is empty or missing", () => {
    expect(needsDisplayNamePrompt("", "ivan@mail.com")).toBe(true);
    expect(needsDisplayNamePrompt("   ", "ivan@mail.com")).toBe(true);
    expect(needsDisplayNamePrompt(null, "ivan@mail.com")).toBe(true);
    expect(needsDisplayNamePrompt(undefined, "ivan@mail.com")).toBe(true);
  });
});
