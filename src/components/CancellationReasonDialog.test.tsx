import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { LanguageProvider } from "@/contexts/LanguageContext";
import CancellationReasonDialog from "./CancellationReasonDialog";

it("asks only for the reason, in English too, and closes on a press outside", async () => {
  localStorage.setItem("language", "en");
  const onClose = vi.fn();
  const onConfirm = vi.fn();
  render(<LanguageProvider><CancellationReasonDialog isOpen onClose={onClose} onConfirm={onConfirm} /></LanguageProvider>);

  expect(screen.getByRole("dialog", { name: "Reason" })).toBeVisible();
  expect(screen.getAllByRole("button")).toHaveLength(1);
  expect(screen.getAllByRole("checkbox")).toHaveLength(4);
  await userEvent.click(screen.getByText("Plans changed"));
  await userEvent.click(screen.getByRole("button", { name: "Cancel booking" }));
  expect(onConfirm).toHaveBeenCalledWith(["Plans changed"], "");

  fireEvent.pointerDown(document.querySelector("[data-state=open].fixed.inset-0")!);
  expect(onClose).toHaveBeenCalled();
});
