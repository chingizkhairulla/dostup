import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { getItem, setItem, removeItem } = Storage.prototype;

/** Opens a page in a tab: the tab's own storage survives a refresh, localStorage is common. */
async function openTab(own: Record<string, string>) {
  Object.assign(Storage.prototype, { getItem, setItem, removeItem });
  sessionStorage.clear();
  for (const [key, value] of Object.entries(own)) sessionStorage.setItem(key, value);
  vi.resetModules();
  (await import("./tabAccount")).keepAccountPerTab();
}
const ownStorage = () => ({ ...sessionStorage }) as Record<string, string>;
const signIn = (name: string) => {
  localStorage.setItem("creator_token", `token-${name}`);
  localStorage.setItem("profile_id", name);
};
const account = () => [localStorage.getItem("creator_token"), localStorage.getItem("profile_id")];

describe("an account in every tab", () => {
  beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
  afterEach(() => { Object.assign(Storage.prototype, { getItem, setItem, removeItem }); });

  it("survives a refresh after another tab signed in to a different profile", async () => {
    await openTab({});
    signIn("buyer");
    const first = ownStorage();

    await openTab({});
    expect(account()).toEqual(["token-buyer", "buyer"]);
    signIn("seller");

    await openTab(first);
    expect(account()).toEqual(["token-buyer", "buyer"]);
    await openTab({});
    expect(account()).toEqual(["token-seller", "seller"]);
  });

  it("stays when another tab signs out, and the other way round", async () => {
    await openTab({});
    signIn("buyer");
    const first = ownStorage();
    await openTab({});
    signIn("seller");
    const second = ownStorage();

    await openTab(first);
    localStorage.removeItem("creator_token");
    localStorage.removeItem("profile_id");
    expect(account()).toEqual([null, null]);
    const signedOut = ownStorage();

    await openTab(second);
    expect(account()).toEqual(["token-seller", "seller"]);
    await openTab(signedOut);
    expect(account()).toEqual([null, null]);
    await openTab({});
    expect(account()).toEqual(["token-seller", "seller"]);
  });

  it("leaves other settings common to all tabs", async () => {
    await openTab({});
    localStorage.setItem("language", "kk");
    await openTab({});
    expect(localStorage.getItem("language")).toBe("kk");
  });
});
