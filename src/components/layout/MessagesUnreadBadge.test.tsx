import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import MessagesUnreadBadge from "@/components/layout/MessagesUnreadBadge";

const { auth, invokeApi } = vi.hoisted(() => ({
  auth: { current: {} as Record<string, unknown> },
  invokeApi: vi.fn(async (..._args: unknown[]) => ({ contacts: [{ peer_id: "p1", unread: 3 }] })),
}));
vi.mock("@/contexts/SimpleAuthContext", () => ({ useSimpleAuth: () => auth.current }));
vi.mock("@/lib/sessionApi", () => ({ invokeApi, creatorCreds: () => ({}), studentCreds: () => ({}) }));

const show = (session: Record<string, unknown>) => {
  auth.current = session;
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MessagesUnreadBadge />
    </QueryClientProvider>,
  );
};

beforeEach(() => invokeApi.mockClear());

it.each([
  ["buyer", { status: "authenticated", profileType: "buyer", user: { id: "b1" } }, "buyer"],
  ["seller", { status: "authenticated", profileType: "creator", user: null }, "creator"],
])("shows unread messages to a %s", async (_name, session, side) => {
  show(session);
  expect(await screen.findByTestId("messages-unread")).toHaveTextContent("3");
  expect(invokeApi).toHaveBeenCalledWith("direct-messages", expect.objectContaining({ as: side }));
});

it.each([
  ["a guest", { status: "guest", profileType: null, user: null }],
  ["a person without a profile yet", { status: "authenticated", profileType: null, user: null }],
])("asks for nothing for %s", (_name, session) => {
  show(session);
  expect(invokeApi).not.toHaveBeenCalled();
});
