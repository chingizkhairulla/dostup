import { describe, expect, it } from "vitest";
import { supportedReceiptClipboardMime } from "./receiptClipboard";

describe("receipt clipboard formats", () => {
  it("accepts copied PDFs", () => {
    expect(supportedReceiptClipboardMime(["text/plain", "application/pdf"])).toBe("application/pdf");
  });

  it("accepts images exposed by browser clipboard APIs", () => {
    expect(supportedReceiptClipboardMime(["text/html", "image/png"])).toBe("image/png");
    expect(supportedReceiptClipboardMime(["image/avif"])).toBe("image/avif");
  });

  it("does not treat copied text or HTML as a receipt file", () => {
    expect(supportedReceiptClipboardMime(["text/plain", "text/html"])).toBeNull();
    expect(supportedReceiptClipboardMime([])).toBeNull();
  });
});
