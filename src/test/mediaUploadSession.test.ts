import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

function readFunction(path: string) {
  return readFileSync(resolve(process.cwd(), "supabase/functions", path), "utf8");
}

describe("media upload access", () => {
  it("takes the avatar owner from an active session", () => {
    const source = readFunction("_shared/presigned-upload.ts");

    expect(source).not.toMatch(/body\.profileId/);
    expect(source).toMatch(/resolveSessionProfileId\(supabase, session\)/);
    expect(source).toMatch(/\.gt\('expires_at'/);
  });

  it("takes the seller from the session", () => {
    const source = readFunction("upload-product-media/index.ts");

    expect(source).not.toMatch(/creatorName/);
    expect(source).not.toMatch(/set_s3_cors/);
  });
});
