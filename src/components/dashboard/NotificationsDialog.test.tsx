import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LanguageProvider } from "@/contexts/LanguageContext";
import NotificationsDialog from "@/components/dashboard/NotificationsDialog";

const originalInnerWidth = window.innerWidth;

const setSize = (el: HTMLElement, dims: Partial<Record<"scrollWidth" | "clientWidth" | "scrollHeight" | "clientHeight" | "scrollLeft" | "scrollTop", number>>) => {
  for (const [key, value] of Object.entries(dims)) {
    Object.defineProperty(el, key, { value, configurable: true });
  }
};

const touch = (clientX: number, clientY: number) => ({ clientX, clientY });

describe("NotificationsDialog mobile touch scrolling", () => {
  beforeEach(() => {
    Object.defineProperty(window, "innerWidth", { value: 390, configurable: true });
  });

  afterEach(() => {
    Object.defineProperty(window, "innerWidth", { value: originalInnerWidth, configurable: true });
  });

  it("allows horizontal touch scrolling in the input and attachment strip, while blocking header drags", () => {
    render(
      <LanguageProvider>
        <NotificationsDialog open onOpenChange={() => {}} fill title="Поддержка">
          <div data-chat-scroll data-testid="messages">
            <p>msg</p>
          </div>
          <div data-chat-scroll-x data-testid="attachments">
            <span>file1</span>
          </div>
          <input data-testid="composer-input" defaultValue="Очень длинный текст для прокрутки" />
        </NotificationsDialog>
      </LanguageProvider>,
    );

    const header = screen.getByText("Поддержка");
    const attachments = screen.getByTestId("attachments");
    const input = screen.getByTestId("composer-input");
    const messages = screen.getByTestId("messages");

    setSize(attachments, { scrollWidth: 500, clientWidth: 300, scrollHeight: 80, clientHeight: 80, scrollLeft: 50 });
    setSize(input, { scrollWidth: 600, clientWidth: 250, scrollHeight: 40, clientHeight: 40, scrollLeft: 0 });
    setSize(messages, { scrollWidth: 390, clientWidth: 390, scrollHeight: 800, clientHeight: 400, scrollTop: 100 });

    // Non-scrollable header must stay blocked.
    fireEvent.touchStart(header, { touches: [touch(100, 20)] });
    const headerMove = fireEvent.touchMove(header, { touches: [touch(100, 50)] });
    expect(headerMove).toBe(false);

    // Attachment strip scrolls horizontally in the middle.
    fireEvent.touchStart(attachments, { touches: [touch(200, 500)] });
    const stripMove = fireEvent.touchMove(attachments, { touches: [touch(150, 502)] });
    expect(stripMove).toBe(true);

    // Attachment strip blocks overscroll past left edge.
    setSize(attachments, { scrollLeft: 0 });
    fireEvent.touchStart(attachments, { touches: [touch(100, 500)] });
    const stripEdgeMove = fireEvent.touchMove(attachments, { touches: [touch(150, 502)] });
    expect(stripEdgeMove).toBe(false);

    // Vertical swipe on attachment strip is blocked so the viewport cannot be dragged.
    setSize(attachments, { scrollLeft: 50 });
    fireEvent.touchStart(attachments, { touches: [touch(100, 500)] });
    const stripVerticalMove = fireEvent.touchMove(attachments, { touches: [touch(102, 540)] });
    expect(stripVerticalMove).toBe(false);

    // Input allows horizontal swipe to scroll long text.
    fireEvent.touchStart(input, { touches: [touch(200, 600)] });
    const inputHorizontalMove = fireEvent.touchMove(input, { touches: [touch(120, 602)] });
    expect(inputHorizontalMove).toBe(true);

    // Single-line input still blocks vertical swipe to avoid viewport rubber-banding.
    fireEvent.touchStart(input, { touches: [touch(200, 600)] });
    const inputVerticalMove = fireEvent.touchMove(input, { touches: [touch(202, 650)] });
    expect(inputVerticalMove).toBe(false);

    // Message list scrolls vertically in the middle and blocks at top edge.
    fireEvent.touchStart(messages, { touches: [touch(200, 300)] });
    const msgMove = fireEvent.touchMove(messages, { touches: [touch(200, 260)] });
    expect(msgMove).toBe(true);

    setSize(messages, { scrollTop: 0 });
    fireEvent.touchStart(messages, { touches: [touch(200, 300)] });
    const msgTopEdgeMove = fireEvent.touchMove(messages, { touches: [touch(200, 340)] });
    expect(msgTopEdgeMove).toBe(false);
  });
});
