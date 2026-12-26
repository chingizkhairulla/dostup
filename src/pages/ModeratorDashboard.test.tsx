import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/contexts/LanguageContext";
import ModeratorDashboard from "./ModeratorDashboard";

vi.mock("@/hooks/useFCMRegistration", () => ({ useFCMRegistration: () => undefined }));
vi.mock("@/components/SupportChat", () => ({ default: () => <p>открытый чат</p> }));
vi.mock("@/integrations/supabase/client", () => {
  const channel = { on: () => channel, subscribe: () => channel };
  return { supabase: { channel: () => channel, removeChannel: () => undefined, auth: {} } };
});

const thread = (id: string, name: string, unread: number) => ({
  id, user_type: "student", user_ref: id, display_name: name,
  last_message_at: "2026-12-20T10:00:00Z", last_message_preview: "Привет", unread_for_moderator: unread,
});

beforeEach(() => {
  localStorage.setItem("moderator_token", "moderator");
  localStorage.setItem("language", "ru");
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
    const { action } = JSON.parse(String(init.body));
    return Response.json({
      success: true, creators: [], totals: { students: 0 }, topics: [], reports: [],
      threads: action === "support_list_threads" ? [thread("a", "Алия", 3), thread("b", "Борис", 1)] : [],
    });
  }));
});
afterEach(() => { localStorage.clear(); vi.unstubAllGlobals(); });

it("removes the unread counter as soon as the chat is opened", async () => {
  render(<MemoryRouter><LanguageProvider><ModeratorDashboard /></LanguageProvider></MemoryRouter>);
  const [menu] = await screen.findAllByRole("button", { name: /Сообщения/ });
  await waitFor(() => expect(within(menu).getByText("2")).toBeInTheDocument());

  fireEvent.click(menu);
  expect(screen.getByText("3")).toBeInTheDocument();
  fireEvent.click(screen.getByText("Алия"));

  expect(screen.getByText("открытый чат")).toBeInTheDocument();
  expect(screen.queryByText("3")).toBeNull();
  expect(within(menu).getByText("1")).toBeInTheDocument();
});
