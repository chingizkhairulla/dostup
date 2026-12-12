import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { invokeApi } from "@/lib/sessionApi";
import { slotInterval, toInstant } from "../../../supabase/functions/_shared/lessonMove";
import MoveLessonDialog from "./MoveLessonDialog";

vi.mock("@/lib/sessionApi", () => ({ invokeApi: vi.fn() }));
vi.mock("@/contexts/TimezoneContext", () => ({ useTimezone: () => ({ timezone: { offset: 5 } }) }));

const date = "2026-12-11";
const original = slotInterval(date, "10:00", "11:00");
const context = {
  role: "teacher",
  original,
  busy: [],
  freeSlots: [],
  workStart: "09:00",
  workEnd: "21:00",
  now: toInstant(date, "08:00"),
};

function openMoveDialog() {
  const client = new QueryClient();
  return render(
    <QueryClientProvider client={client}>
      <LanguageProvider>
        <MoveLessonDialog
          target={{ slotId: "slot", date, startTime: "10:00", endTime: "11:00" }}
          creds={{}}
          onClose={vi.fn()}
          onMoved={vi.fn()}
        />
      </LanguageProvider>
    </QueryClientProvider>,
  );
}

describe("Move lesson dialog", () => {
  beforeEach(() => {
    localStorage.setItem("language", "en");
    vi.spyOn(Date, "now").mockReturnValue(context.now * 60000);
    vi.mocked(invokeApi).mockReset();
  });

  afterEach(() => vi.restoreAllMocks());

  it("shows the original time without Done and gives free and busy times different outlines", async () => {
    vi.mocked(invokeApi).mockResolvedValue({ ...context, busy: [slotInterval(date, "11:30", "12:30")] });
    openMoveDialog();

    expect(screen.getByRole("button", { name: "10:00" })).toHaveClass("border-border");
    expect(screen.queryByRole("button", { name: "Done" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "+30 min" }));
    expect(await screen.findByRole("button", { name: "Done" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "10:30" })).toHaveClass("border-green-600/60");

    fireEvent.click(screen.getByRole("button", { name: "+1 hour" }));
    expect(await screen.findByRole("button", { name: "Busy" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "11:00" })).toHaveClass("border-red-500/70");

    fireEvent.click(screen.getByRole("button", { name: "+1 hour" }));
    expect(screen.queryByRole("button", { name: "Done" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "10:00" })).toHaveClass("border-border");
  });

  it("renders the empty day and shows the next day's free slot when navigating", async () => {
    vi.mocked(invokeApi)
      .mockResolvedValueOnce({ ...context, workStart: "09:30", workEnd: "10:00" })
      .mockResolvedValueOnce({
        ...context,
        freeSlots: [{ id: "free-slot", ...slotInterval("2026-12-12", "16:00", "17:00") }],
      });
    openMoveDialog();

    fireEvent.click(screen.getByRole("button", { name: "Other time or day" }));
    const suggestions = within(screen.getByRole("dialog", { name: "Other time or day" }));
    expect(await suggestions.findByText(/no suitable/i)).toBeVisible();
    fireEvent.click(suggestions.getByRole("button", { name: "Next day" }));
    expect(await suggestions.findByRole("button", { name: /16:00 – 17:00/ })).toBeVisible();
  });

  it("shows a retry when loading slots fails", async () => {
    vi.mocked(invokeApi)
      .mockRejectedValueOnce(new Error("Request failed"))
      .mockResolvedValueOnce(context);
    openMoveDialog();

    fireEvent.click(screen.getByRole("button", { name: "Other time or day" }));
    const suggestions = within(screen.getByRole("dialog", { name: "Other time or day" }));
    expect(await suggestions.findByText("Could not load times")).toBeVisible();
    fireEvent.click(suggestions.getByRole("button", { name: "Try again" }));
    expect(await suggestions.findByRole("button", { name: "09:00 – 10:00" })).toBeVisible();
  });
});
