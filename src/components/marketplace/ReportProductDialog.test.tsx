import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { ReportProductDialog } from "./ReportProductDialog";

const { invokeApi, toast } = vi.hoisted(() => ({ invokeApi: vi.fn(), toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/lib/sessionApi", () => ({ invokeApi, sessionCreds: () => ({ sessionToken: "session" }) }));
vi.mock("@/contexts/SimpleAuthContext", () => ({ useSimpleAuth: () => ({ status: "authenticated" }) }));

const HINT = "Изменения не сохранятся";
const cross = () => screen.getByRole("button", { name: "Закрыть" });
const press = (pointerType: string) => {
  // jsdom has no PointerEvent, so the pointer type is put on a plain event.
  const down = new MouseEvent("pointerdown", { bubbles: true, cancelable: true });
  Object.defineProperty(down, "pointerType", { value: pointerType });
  fireEvent(cross(), down);
  fireEvent.click(cross());
};
const openDialog = () => {
  render(<MemoryRouter><LanguageProvider><ReportProductDialog productId="p1" productTitle="SAT" /></LanguageProvider></MemoryRouter>);
  fireEvent.click(screen.getByRole("button", { name: "Пожаловаться" }));
};

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.setItem("language", "ru");
});

it("shows the red hint after the first tap on a phone and closes after the second", () => {
  openDialog();
  press("touch");
  expect(screen.getByRole("alert")).toHaveTextContent(HINT);
  expect(screen.getByRole("alert")).toHaveClass("text-destructive", "border-destructive", "bg-white");
  press("touch");
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("closes after the first click of a mouse", () => {
  openDialog();
  press("mouse");
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("sends the reason «Другая» with its comment", async () => {
  invokeApi.mockResolvedValue({ success: true });
  openDialog();
  const submit = screen.getByRole("button", { name: "Отправить жалобу" });
  expect(submit).toBeDisabled();
  fireEvent.click(screen.getByRole("radio", { name: "Другая" }));
  expect(submit).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Опишите, что произошло (обязательно)"), { target: { value: " Обман " } });
  fireEvent.click(submit);
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Жалоба отправлена"));
  expect(invokeApi.mock.calls[0].slice(0, 2)).toEqual(["support-api", expect.objectContaining({
    action: "report_product", product_id: "p1", reason: "Другая", description: "Обман",
  })]);
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("says why the report was refused", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  invokeApi.mockRejectedValue(new Error("Ваша жалоба уже находится на проверке"));
  openDialog();
  fireEvent.click(screen.getByRole("radio", { name: "Неприемлемый контент" }));
  fireEvent.click(screen.getByRole("button", { name: "Отправить жалобу" }));
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Ваша жалоба уже находится на проверке"));
  expect(screen.getByRole("dialog")).toBeInTheDocument();
});
