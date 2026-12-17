import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const functionsDir = resolve(process.cwd(), "supabase/functions");
const coveredByMediaUpload = ["_shared/presigned-upload.ts", "upload-product-media/index.ts"];

describe("search by login and name", () => {
  it("never passes raw values to ilike", () => {
    const files = (readdirSync(functionsDir, { recursive: true }) as string[])
      .map((file) => file.replace(/\\/g, "/"))
      .filter((file) => file.endsWith(".ts") && !coveredByMediaUpload.includes(file));

    const raw = files.filter((file) =>
      /\.ilike\([^,]+,(?!\s*escapeIlike\()/.test(readFileSync(resolve(functionsDir, file), "utf8")),
    );

    expect(raw).toEqual([]);
  });
});
