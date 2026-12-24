import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import handler from "../../api/predict-category";

const fetchMock = vi.fn();

function request(body: unknown) {
  return new Request("https://dostup.test/api/predict-category", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

function reply(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status });
}

describe("predict-category api", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("SUPABASE_URL", "https://test.supabase.co");
    vi.stubEnv("SUPABASE_ANON_KEY", "anon");
    vi.stubEnv("GEMINI_API_KEY", "gemini-key");
    vi.stubEnv("OPENAI_API_KEY", "");
  });

  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("rejects requests without a token", async () => {
    const response = await handler(request({ title: "IELTS" }));

    expect(response.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    { valid: false },
    { valid: true, needsOnboarding: true },
    { valid: true, profileType: "buyer" },
  ])("does not call AI for session %o", async (session) => {
    fetchMock.mockResolvedValueOnce(reply(session));

    const response = await handler(request({ token: "t", title: "IELTS" }));

    expect(response.status).toBe(401);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("passes the session cookie on", async () => {
    fetchMock.mockResolvedValueOnce(reply({ valid: false }));
    const signedIn = request({ token: "t", title: "IELTS" });
    signedIn.headers.set("cookie", "session=1");

    await handler(signedIn);

    expect(fetchMock.mock.calls[0][1].headers.Cookie).toBe("session=1");
  });

  it("returns the prediction for a seller", async () => {
    const prediction = { categorySlug: "materials", subcategorySlug: null, topic: null };
    fetchMock
      .mockResolvedValueOnce(reply({ valid: true, profileType: "creator" }))
      .mockResolvedValueOnce(
        reply({ candidates: [{ content: { parts: [{ text: JSON.stringify(prediction) }] } }] }),
      );

    const response = await handler(request({ token: "t", title: "IELTS" }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(prediction);
  });

  it("does not expose the provider error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    fetchMock
      .mockResolvedValueOnce(reply({ valid: true, profileType: "school" }))
      .mockResolvedValueOnce(reply({ error: "secret details" }, 400));

    const response = await handler(request({ token: "t", title: "IELTS" }));

    expect(response.status).toBe(502);
    expect(await response.text()).not.toContain("secret details");
  });
});
