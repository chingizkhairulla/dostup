import { browserDeviceId } from "@/lib/deviceId";

export const FUNCTIONS_URL = "/functions/v1";
export const COOKIE_LOGIN_HEADER = { "x-dostup-cookie": "1" };

/** Moderation bans also cover the browser, so every call names it. Uploads and links go as they are. */
function withDeviceId(body: BodyInit | null | undefined) {
  if (typeof body !== "string") return body;
  try {
    return JSON.stringify({ ...JSON.parse(body), deviceId: browserDeviceId() });
  } catch {
    return body;
  }
}

let filePass = { session: "", value: "" };

export function sameSiteFunctions(supabaseUrl: string): typeof fetch {
  const remote = `${supabaseUrl}${FUNCTIONS_URL}/`;
  return async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    if (!url.startsWith(remote)) return fetch(input, init);
    const headers = new Headers(init?.headers);
    for (const [name, value] of Object.entries(COOKIE_LOGIN_HEADER)) headers.set(name, value);
    const response = await fetch(`${FUNCTIONS_URL}/${url.slice(remote.length)}`, { ...init, headers, body: withDeviceId(init?.body) });
    const [session, value] = (response.headers.get("x-dostup-files") || "").split(" ");
    if (value) filePass = { session, value };
    return response;
  };
}

export function fileCredential(token: string): string {
  return filePass.session === token ? filePass.value : token;
}
