import { describe, expect, it } from "vitest";
import { nicknameError, shortPersonName } from "./nickname";

describe("nicknameError", () => {
  it("follows the DB rules", () => {
    expect(nicknameError("ivan")).toBeNull();
    expect(nicknameError("a_b.c1")).toBeNull();
    expect(nicknameError("ivan ivanov")).toBe("nicknameChars");
    expect(nicknameError("иван")).toBe("nicknameChars");
    expect(nicknameError("iv:an")).toBe("nicknameChars");
    expect(nicknameError("iv")).toBe("nicknameShort");
    expect(nicknameError(".ivan")).toBe("nicknameDots");
    expect(nicknameError("ivan.")).toBe("nicknameDots");
    expect(nicknameError("iv..an")).toBe("nicknameDots");
    expect(nicknameError("_ivan")).toBe("nicknameDots");
    expect(nicknameError("ivan_")).toBe("nicknameDots");
    expect(nicknameError("iv__an")).toBe("nicknameDots");
    expect(nicknameError("iv._an")).toBe("nicknameDots");
    expect(nicknameError("___")).toBe("nicknameDots");
    expect(nicknameError("._.")).toBe("nicknameDots");
    expect(nicknameError("iv_an.ok")).toBeNull();
  });
});

describe("nicknameError: swear words", () => {
  it("bans a swear word as a whole part, not inside other words", () => {
    for (const v of ["hui", "hui123", "big.ass", "nazi_88", "qotaq", "x.fuck.y", "pizda", "condom1", "blya.blya", "dolbaeb", "her", "porno1", "virgin", "nahui", "zhid", "sigeyin", "motherfucker"]) expect(nicknameError(v)).toBe("nicknameBanned");
    for (const v of ["nazira", "kotlin", "classic", "analytics", "sukhrob", "testseller"]) expect(nicknameError(v)).toBeNull();
  });
});

describe("shortPersonName", () => {
  it("keeps first name and last initial", () => {
    expect(shortPersonName("Асель Жумабаева")).toBe("Асель Ж.");
    expect(shortPersonName("  Асель \t  Жумабаева  ")).toBe("Асель Ж.");
    expect(shortPersonName("Асель")).toBe("Асель");
    expect(shortPersonName("   ")).toBe("");
  });
});
