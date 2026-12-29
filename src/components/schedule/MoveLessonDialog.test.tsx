import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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

  // Mockup «Перенос уроков», step 0: nothing changed yet, the same time, no «Готово».
  it("opens on the lesson's time without Done and without colour", async () => {
    vi.mocked(invokeApi).mockResolvedValue(context);
    openMoveDialog();

    expect(screen.queryByRole("button", { name: "Done" })).not.toBeInTheDocument();
    expect(screen.getByTestId("move-time")).toHaveAttribute("data-tone", "neutral");
    expect(screen.getByRole("button", { name: "10:00" })).toBeVisible();
  });

  // Ticket: «Загрузка» in place of «Готово» made every change wait. The day is loaded once,
  // when the window opens, and each change is checked on the spot.
  it("loads the day when it opens and checks each change at once, never showing Loading", async () => {
    vi.mocked(invokeApi).mockResolvedValue({ ...context, busy: [slotInterval(date, "11:30", "12:30")] });
    openMoveDialog();
    await waitFor(() => expect(invokeApi).toHaveBeenCalledTimes(1));
    expect(vi.mocked(invokeApi).mock.calls[0][1]).toMatchObject({ action: "move_context", slotId: "slot" });

    fireEvent.click(screen.getByRole("button", { name: "+30 min" }));
    expect(screen.getByRole("button", { name: "Done" })).toBeEnabled();
    expect(screen.getByTestId("move-time")).toHaveAttribute("data-tone", "free");
    expect(screen.queryByText(/Loading/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "+1 hour" }));
    expect(screen.getByRole("button", { name: "Busy" })).toBeDisabled();
    expect(screen.getByTestId("move-time")).toHaveAttribute("data-tone", "busy");

    fireEvent.click(screen.getByRole("button", { name: "+1 hour" }));
    expect(screen.queryByRole("button", { name: "Done" })).not.toBeInTheDocument();
    expect(screen.getByTestId("move-time")).toHaveAttribute("data-tone", "neutral");
    // One load for the whole day: the changes above asked the server nothing.
    expect(invokeApi).toHaveBeenCalledTimes(1);
  });

  it("keeps a gray Done, not Loading, while the day is still on its way", async () => {
    vi.mocked(invokeApi).mockReturnValue(new Promise(() => {}));
    openMoveDialog();

    fireEvent.click(screen.getByRole("button", { name: "+30 min" }));
    expect(screen.getByRole("button", { name: "Done" })).toBeDisabled();
    expect(screen.queryByText(/Loading/)).not.toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("lights the chosen shift light orange", async () => {
    vi.mocked(invokeApi).mockResolvedValue(context);
    openMoveDialog();
    const shift = screen.getByRole("button", { name: "+30 min" });

    fireEvent.click(shift);
    expect(shift).toHaveAttribute("aria-pressed", "true");
    expect(shift).toHaveClass("bg-primary/10", "text-primary");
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
