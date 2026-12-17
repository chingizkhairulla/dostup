import { afterEach, describe, expect, it } from "vitest";
import { isOverlayClick } from "./outsideClick";

// Customer report (seller schedule): with the «Удалить» confirmation open, a click outside it
// — or on «Удалить» itself — also cleared the chosen day. The schedule clears the day on a
// click outside the calendar, and confirmations (role="alertdialog") were not recognised.
afterEach(() => {
  document.body.innerHTML = "";
});

const el = (html: string) => {
  document.body.insertAdjacentHTML("beforeend", html);
  return document.body.lastElementChild as HTMLElement;
};

describe("a click while something floats over the schedule", () => {
  it("is ignored inside a confirmation and while one is open", () => {
    const confirm = el('<div role="alertdialog"><button id="delete">Удалить</button></div>');
    const page = el('<main id="page"></main>');
    expect(isOverlayClick(confirm.querySelector("#delete")!)).toBe(true);
    expect(isOverlayClick(page)).toBe(true);
  });

  it("is ignored inside a dialog and while one is open", () => {
    const dialog = el('<div role="dialog"><span id="x"></span></div>');
    const page = el('<main id="page"></main>');
    expect(isOverlayClick(dialog.querySelector("#x")!)).toBe(true);
    expect(isOverlayClick(page)).toBe(true);
  });

  // The «Точно отменить занятие?» popover: a click outside only closes it.
  it("is ignored inside a popover and while one is open", () => {
    const popover = el('<div data-radix-popper-content-wrapper><button id="yes">Да</button></div>');
    const page = el('<main id="page"></main>');
    expect(isOverlayClick(popover.querySelector("#yes")!)).toBe(true);
    expect(isOverlayClick(page)).toBe(true);
  });

  it("counts as a click outside when nothing floats over the page", () => {
    const page = el('<main><p id="text"></p></main>');
    expect(isOverlayClick(page.querySelector("#text")!)).toBe(false);
  });
});
