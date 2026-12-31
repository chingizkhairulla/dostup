import { act, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import AccountLanguageSync from "@/components/AccountLanguageSync";
import { LanguageProvider, useLanguage } from "@/contexts/LanguageContext";
import { clearAppSession } from "@/lib/creatorAuth";

const invoke = vi.hoisted(() => vi.fn());
const auth = vi.hoisted(() => ({ sessionToken: null as string | null }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke } } }));
vi.mock("@/contexts/SimpleAuthContext", () => ({ useSimpleAuth: () => auth }));

let account: string | null = null;
const Page = () => {
  const { language, setLanguage } = useLanguage();
  return <><p>shown {language}</p><button onClick={() => setLanguage("en")}>pick en</button></>;
};
const open = () => render(<LanguageProvider><AccountLanguageSync /><Page /></LanguageProvider>);
const signIn = () => {
  auth.sessionToken = "token";
  localStorage.setItem("creator_token", "token");
};

beforeEach(() => {
  localStorage.clear();
  auth.sessionToken = null;
  account = null;
  // The same rule as the account-language function.
  invoke.mockReset().mockImplementation(async (_: string, { body }: { body: { language: string; chosen: boolean } }) => {
    if (body.chosen || !account) account = body.language;
    return { data: { language: account }, error: null };
  });
});

it("is Russian for a guest and asks the server nothing", () => {
  open();
  screen.getByText("shown ru");
  expect(invoke).not.toHaveBeenCalled();
});

it("shows the account language when the guest did not pick one", async () => {
  account = "kk";
  signIn();
  open();
  await screen.findByText("shown kk");
  expect(localStorage.getItem("language")).toBe("kk");
});

it("keeps the language picked before signing in and saves it", async () => {
  account = "kk";
  const guest = open();
  act(() => screen.getByRole("button").click());
  guest.unmount();
  signIn();
  open();
  await waitFor(() => expect(account).toBe("en"));
  screen.getByText("shown en");
  await waitFor(() => expect(localStorage.getItem("language_choice")).toBeNull());
});

it("saves the device language when the account has none", async () => {
  localStorage.setItem("language", "kk");
  signIn();
  open();
  await waitFor(() => expect(account).toBe("kk"));
});

it("saves a change made while signed in, and sends it again if saving failed", async () => {
  account = "ru";
  signIn();
  const first = open();
  await waitFor(() => expect(invoke).toHaveBeenCalledTimes(1));
  invoke.mockResolvedValueOnce({ data: null, error: new Error("offline") });
  act(() => screen.getByRole("button").click());
  await waitFor(() => expect(invoke).toHaveBeenCalledTimes(2));
  expect(account).toBe("ru");
  first.unmount();
  open();
  await waitFor(() => expect(account).toBe("en"));
});

it("does not count the language left after signing out as a choice", async () => {
  localStorage.setItem("language", "en");
  localStorage.setItem("language_choice", "en");
  localStorage.setItem("creator_token", "old");
  clearAppSession();
  expect(localStorage.getItem("language")).toBe("en");
  account = "kk";
  signIn();
  open();
  await screen.findByText("shown kk");
});
