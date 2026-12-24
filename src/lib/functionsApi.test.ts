import { afterEach, expect, it, vi } from "vitest";
import { fileCredential, sameSiteFunctions } from "@/lib/functionsApi";

afterEach(() => vi.unstubAllGlobals());

it("sends functions through the site and leaves the rest alone", async () => {
  const fetchMock = vi.fn(async () => new Response("{}", { headers: { "x-dostup-files": "cookie:session:1 file:abc" } }));
  vi.stubGlobal("fetch", fetchMock);
  const send = sameSiteFunctions("https://db.test");

  await send("https://db.test/functions/v1/checkout?x=1", { method: "POST", headers: { apikey: "key" }, body: "{}" });
  const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit & { headers: Headers }];
  expect(url).toBe("/functions/v1/checkout?x=1");
  expect(init).toMatchObject({ method: "POST", body: "{}" });
  expect(Object.fromEntries([...init.headers])).toEqual({ apikey: "key", "x-dostup-cookie": "1" });

  expect(fileCredential("cookie:session:1")).toBe("file:abc");
  expect(fileCredential("cookie:session:2")).toBe("cookie:session:2");

  await send("https://db.test/rest/v1/products", { method: "GET" });
  expect(fetchMock.mock.calls[1]).toEqual(["https://db.test/rest/v1/products", { method: "GET" }]);
});
