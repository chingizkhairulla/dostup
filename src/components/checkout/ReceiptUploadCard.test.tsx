import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ReceiptUploadCard from "./ReceiptUploadCard";

const { invokeForm, toastError } = vi.hoisted(() => ({ invokeForm: vi.fn(), toastError: vi.fn() }));

vi.mock("@/contexts/LanguageContext", () => ({ useLanguage: () => ({ t: (key: string) => key, language: "ru" }) }));
vi.mock("@/lib/sessionApi", () => ({
  FunctionInvokeError: class extends Error {},
  fetchBuyerReceiptBlob: vi.fn(),
  invokeApi: vi.fn(),
  invokeForm,
}));
vi.mock("sonner", () => ({ toast: { error: toastError, success: vi.fn() } }));

const pdf = (type = "application/pdf") => new File(["%PDF-1.4 receipt"], "receipt.pdf", { type });
const sentFile = () => (invokeForm.mock.calls[0][1] as FormData).get("file") as File;
const setClipboard = (read: () => Promise<unknown>) =>
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { read } });

describe("ReceiptUploadCard", () => {
  beforeEach(() => {
    invokeForm.mockReset().mockResolvedValue({ verification_status: "manual_review", purchase_status: "pending", rejection_reason: null, submission: null });
    toastError.mockReset();
    render(<ReceiptUploadCard purchaseId="purchase" sessionToken="token" submission={null} onSubmitted={vi.fn()} />);
  });
  afterEach(cleanup);

  it("uploads a pasted PDF", async () => {
    fireEvent.paste(screen.getByRole("textbox"), { clipboardData: { files: [pdf()], items: [], getData: () => "" } });
    await waitFor(() => expect(invokeForm).toHaveBeenCalledTimes(1));
    expect(sentFile().type).toBe("application/pdf");
  });

  it("recognizes a PDF that came without a type", async () => {
    const item = { kind: "file", type: "", getAsFile: () => pdf("") };
    fireEvent.paste(screen.getByRole("textbox"), { clipboardData: { files: [], items: [item], getData: () => "" } });
    await waitFor(() => expect(invokeForm).toHaveBeenCalledTimes(1));
    expect(sentFile().type).toBe("application/pdf");
  });

  it("uploads a file chosen on the device", async () => {
    fireEvent.change(screen.getByLabelText("receiptChooseFile"), { target: { files: [pdf()] } });
    await waitFor(() => expect(invokeForm).toHaveBeenCalledTimes(1));
    expect(sentFile().name).toBe("receipt.pdf");
  });

  it.each([
    ["hides the copied PDF", async () => [{ types: [] }]],
    ["refuses access", async () => { throw new DOMException("no", "NotAllowedError"); }],
  ])("explains what to do when the browser %s", async (_name, read) => {
    setClipboard(read);
    fireEvent.click(screen.getByRole("button", { name: "receiptPaste" }));
    expect((await screen.findByRole("alert")).textContent).toBe("receiptNotCopied");
    expect(invokeForm).not.toHaveBeenCalled();
  });

  it("rejects a file that is not a receipt", async () => {
    fireEvent.change(screen.getByLabelText("receiptChooseFile"), { target: { files: [new File(["text"], "note.txt", { type: "text/plain" })] } });
    await waitFor(() => expect(toastError).toHaveBeenCalledWith("receiptUnsupportedType"));
    expect(invokeForm).not.toHaveBeenCalled();
  });
});
