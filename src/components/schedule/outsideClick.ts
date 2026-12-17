// The schedule clears the chosen day on a click outside the calendar. A click that lands in,
// or happens while, something floats over the page (a dialog, a confirmation, a popover such
// as «Точно отменить занятие?») is that layer's business: it must not clear the day.
const OVERLAY = [
  '[role="dialog"]',
  '[role="alertdialog"]',
  "[data-radix-popper-content-wrapper]",
  ".login-modal-backdrop",
].join(", ");

export function isOverlayClick(target: Element): boolean {
  return !!document.querySelector(OVERLAY) || !!target.closest(`${OVERLAY}, [data-radix-portal]`);
}
