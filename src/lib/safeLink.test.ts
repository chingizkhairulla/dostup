import { afterEach, describe, expect, it, vi } from "vitest";
import { openLink, safeHref } from "./safeLink";

describe("safe links", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ["https://pay.kaspi.kz/pay/abc", "https://pay.kaspi.kz/pay/abc"],
    [" http://example.com/a?b=1 ", "http://example.com/a?b=1"],
    ["zoom.us/j/123", "https://zoom.us/j/123"],
    ["//zoom.us/j/123", "https://zoom.us/j/123"],
  ])("keeps %s", (link, href) => {
    expect(safeHref(link)).toBe(href);
  });

  it.each([
    "javascript:alert(1)",
    " JaVaScRiPt:alert(1)",
    "java\nscript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "vbscript:msgbox(1)",
    "",
    null,
    undefined,
  ])("rejects %s", (link) => {
    expect(safeHref(link)).toBeUndefined();
  });

  it("opens only safe links and hides the opener", () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);

    openLink("javascript:alert(1)");
    openLink("https://pay.kaspi.kz/pay/abc");

    expect(open.mock.calls).toEqual([
      ["https://pay.kaspi.kz/pay/abc", "_blank", "noopener,noreferrer"],
    ]);
  });
});
