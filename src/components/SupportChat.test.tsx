import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { ChatAttachment } from "@/lib/chatUpload";
import SupportChat from "./SupportChat";

type ThreadProps = {
  send: (text: string, attachments: ChatAttachment[]) => Promise<void>;
  uploadFile: (file: File, kind: "image", signal: AbortSignal) => Promise<ChatAttachment>;
};

let chat: ThreadProps;

vi.mock("@/components/messages/ChatThread", () => ({
  default: (props: ThreadProps) => {
    chat = props;
    return <p>чат</p>;
  },
}));

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

it("sends the session with every support request", async () => {
  localStorage.setItem("creator_token", "session");
  localStorage.setItem("profile_type", "buyer");
  const fetchMock = vi.fn(async (_url: string, _init: RequestInit) =>
    Response.json({ success: true, thread: { id: "thread" }, messages: [], attachment: { path: "thread/a.png" } }));
  vi.stubGlobal("fetch", fetchMock);

  render(
    <QueryClientProvider client={new QueryClient()}>
      <SupportChat userType="student" userRef="ann" displayName="Ann" />
    </QueryClientProvider>,
  );
  expect(screen.getByText("чат")).toBeInTheDocument();
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  await chat.send("привет", []);
  await chat.uploadFile(new File(["x"], "a.png", { type: "image/png" }), "image", new AbortController().signal);

  const tokens = fetchMock.mock.calls.map(([, { body }]) =>
    body instanceof FormData ? body.get("sessionToken") : JSON.parse(String(body)).sessionToken);
  expect(tokens).toEqual(["session", "session", "session"]);
});
