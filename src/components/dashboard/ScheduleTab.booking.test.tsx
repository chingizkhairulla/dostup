import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/contexts/LanguageContext";
import ScheduleTab from "./ScheduleTab";

const fixtures = vi.hoisted(() => ({
  purchases: [
    { product_id: "p1", product: { id: "p1", title: "Математика" } },
    { product_id: "p2", product: { id: "p2", title: "Английский" } },
  ] as Array<{ product_id: string; product: { id: string; title: string }; is_trial?: boolean; trial_ends_at?: string | null }>,
  schedules: [
    { id: "schedule-1", product_id: "p1", seller_name: "Анна К.", event_type: "individual" },
    { id: "schedule-2", product_id: "p2", seller_name: "Ольга С.", event_type: "individual" },
  ],
  book: vi.fn(),
  slots: [] as Array<Record<string, unknown>>,
  gate: null as Promise<void> | null,
}));

vi.mock("@/hooks/useSimplePurchases", async (actual) => ({
  ...await actual<typeof import("@/hooks/useSimplePurchases")>(),
  useSimplePurchases: () => ({ data: fixtures.purchases }),
  useSimpleSchedules: () => ({ data: fixtures.schedules }),
}));
vi.mock("@/contexts/SimpleAuthContext", () => ({ useSimpleAuth: () => ({ user: { id: "buyer" } }) }));
vi.mock("@/hooks/useScheduleNow", () => ({ useScheduleNow: () => Date.UTC(2026, 11, 11, 4) / 60000 }));
vi.mock("@/contexts/TimezoneContext", () => ({
  useTimezone: () => ({
    timezone: { offset: 5 },
    formatSlotTime: (date: string, start: string, end: string) => ({
      date, startTime: start.slice(0, 5), endTime: end.slice(0, 5), timeRange: `${start.slice(0, 5)} – ${end.slice(0, 5)}`,
    }),
  }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    channel: () => {
      const channel = { on: () => channel, subscribe: () => channel };
      return channel;
    },
    removeChannel: vi.fn(),
  },
}));
vi.mock("@/lib/sessionApi", () => ({
  studentCreds: () => ({}),
  invokeApi: async (_name: string, body: Record<string, unknown>) => {
    if (body.action === "student_list_slots") return { slots: fixtures.slots };
    if (body.action === "create") {
      if (fixtures.gate) await fixtures.gate;
      fixtures.book(body.timeSlotId, body.scheduleId);
      fixtures.slots = fixtures.slots.map((slot) => slot.id === body.timeSlotId
        ? { ...slot, booking_id: "booking-1", booked_count: 1 }
        : slot);
      return { booking: { id: "booking-1" } };
    }
    return { requests: [] };
  },
}));

beforeEach(() => {
  fixtures.book.mockClear();
  fixtures.gate = null;
  localStorage.setItem("language", "ru");
  const interval = { date: "2026-12-11", start_time: "11:00", end_time: "12:00", is_available: true, booked_count: 0 };
  fixtures.slots = [
    { ...interval, id: "slot-1", schedule_id: "schedule-1", description: "Тестовое описание урока" },
    { ...interval, id: "slot-2", schedule_id: "schedule-2" },
  ];
});

it("books one slot, disables alternatives in the same interval, and opens read-only details on a second click", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><MemoryRouter><LanguageProvider><ScheduleTab /></LanguageProvider></MemoryRouter></QueryClientProvider>);

  expect(await screen.findByText("Анна К.")).toBeVisible();
  expect(screen.queryByText("Ольга С.")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Все продукты" }));
  fireEvent.click(screen.getByRole("button", { name: /2 свободных слота/ }));
  const group = screen.getByRole("dialog");
  fireEvent.click(within(group).getByRole("button", { name: /Записаться.*Английский/ }));

  await waitFor(() => expect(fixtures.book).toHaveBeenCalledWith("slot-2", "schedule-2"));
  expect(await within(group).findByText("На это время уже есть запись")).toBeVisible();
  expect(screen.getByText("Записаны на 1 слот")).toBeInTheDocument();
  expect(within(group).queryByRole("button", { name: /Записаться.*Математика/ })).not.toBeInTheDocument();
  fireEvent.click(within(group).getByRole("button", { name: /Детали урока.*Английский/ }));
  const details = screen.getByRole("dialog", { name: "Детали урока" });
  expect(within(details).getByText("11:00 – 12:00")).toBeVisible();
  expect(within(details).queryByRole("textbox")).not.toBeInTheDocument();
  expect(fixtures.book).toHaveBeenCalledTimes(1);
});

// Ticket: booking takes one tap, for a single slot and for a group of slots at the same time.
const renderTab = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><MemoryRouter><LanguageProvider><ScheduleTab /></LanguageProvider></MemoryRouter></QueryClientProvider>);
};

it("books a single slot with one tap", async () => {
  renderTab();
  // One product shown: its slot is signed with the seller's name.
  fireEvent.click(await screen.findByRole("button", { name: /Записаться.*Анна К\./ }));

  await waitFor(() => expect(fixtures.book).toHaveBeenCalledWith("slot-1", "schedule-1"));
  expect(fixtures.book).toHaveBeenCalledTimes(1);
});

it("books a group's only free slot with one tap, without opening the list", async () => {
  fixtures.slots = fixtures.slots.map((slot) => slot.id === "slot-1" ? { ...slot, booked_count: 1 } : slot);
  renderTab();
  fireEvent.click(await screen.findByRole("button", { name: "Все продукты" }));
  fireEvent.click(screen.getByRole("button", { name: /1 свободный слот/ }));

  await waitFor(() => expect(fixtures.book).toHaveBeenCalledWith("slot-2", "schedule-2"));
  expect(fixtures.book).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("still opens the list when the group has several free slots to choose from", async () => {
  renderTab();
  fireEvent.click(await screen.findByRole("button", { name: "Все продукты" }));
  fireEvent.click(screen.getByRole("button", { name: /2 свободных слота/ }));

  expect(screen.getByRole("dialog")).toBeVisible();
  expect(fixtures.book).not.toHaveBeenCalled();
});

it("shows the booking on the tap itself and takes it back when the server refuses", async () => {
  fixtures.slots = fixtures.slots.slice(0, 1);
  let refuse = (_error: Error) => {};
  fixtures.gate = new Promise<void>((_, reject) => { refuse = reject; });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><MemoryRouter><LanguageProvider><ScheduleTab /></LanguageProvider></MemoryRouter></QueryClientProvider>);

  fireEvent.click(await screen.findByRole("button", { name: /Записаться/ }));
  // The server has not answered yet.
  expect(await screen.findByText(/индивидуально · 1\/1/)).toBeVisible();
  expect(fixtures.book).not.toHaveBeenCalled();

  refuse(new Error("taken"));
  expect(await screen.findByText(/индивидуально · 0\/1/)).toBeVisible();
});

it("on a trial the other times cannot be taken once one is booked", async () => {
  const purchases = fixtures.purchases;
  fixtures.purchases = [{ product_id: "p1", is_trial: true, trial_ends_at: null, product: { id: "p1", title: "Математика" } }];
  const interval = { date: "2026-12-11", end_time: "12:00", is_available: true };
  fixtures.slots = [
    { ...interval, id: "slot-1", schedule_id: "schedule-1", start_time: "11:00", booking_id: "booking-1", booked_count: 1 },
    { ...interval, id: "slot-3", schedule_id: "schedule-1", start_time: "14:00", end_time: "15:00", booked_count: 0 },
  ];
  try {
    renderTab();
    expect(await screen.findByRole("button", { name: /Детали урока/ })).toBeVisible();
    expect(screen.queryByRole("button", { name: /Записаться/ })).not.toBeInTheDocument();
    expect(fixtures.book).not.toHaveBeenCalled();
  } finally {
    fixtures.purchases = purchases;
  }
});

it("without a trial the other times stay open", async () => {
  const interval = { date: "2026-12-11", end_time: "12:00", is_available: true };
  fixtures.slots = [
    { ...interval, id: "slot-1", schedule_id: "schedule-1", start_time: "11:00", booking_id: "booking-1", booked_count: 1 },
    { ...interval, id: "slot-3", schedule_id: "schedule-1", start_time: "14:00", end_time: "15:00", booked_count: 0 },
  ];
  renderTab();
  expect(await screen.findByRole("button", { name: /Записаться/ })).toBeVisible();
});
