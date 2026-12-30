import { describe, expect, it } from "vitest";
import { needsDisplayNamePrompt } from "@/lib/displayName";

describe("needsDisplayNamePrompt", () => {
  it("never blocks signup or login with a name prompt", () => {
    expect(needsDisplayNamePrompt("ivan", "ivan@mail.com")).toBe(false);
    expect(needsDisplayNamePrompt("studio@pro", "owner@mail.com")).toBe(false);
    expect(needsDisplayNamePrompt("ivan.petrov", "other@mail.com")).toBe(false);
    expect(needsDisplayNamePrompt("IELTS Coach", "coach@mail.com")).toBe(false);
    expect(needsDisplayNamePrompt("", "ivan@mail.com")).toBe(false);
    expect(needsDisplayNamePrompt("   ", "ivan@mail.com")).toBe(false);
    expect(needsDisplayNamePrompt(null, "ivan@mail.com")).toBe(false);
    expect(needsDisplayNamePrompt(undefined, "ivan@mail.com")).toBe(false);
  });
});
