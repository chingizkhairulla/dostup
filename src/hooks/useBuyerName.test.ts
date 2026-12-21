import { describe, expect, it } from "vitest";
import { nameChangeNote } from "@/hooks/useBuyerName";

describe("grey note under the name fields", () => {
  const saved = { firstName: "Аружан", lastName: "Касымова" };

  it("says nothing while the name is the same", () => {
    expect(nameChangeNote(saved, " Аружан ", "Касымова")).toBeNull();
  });

  it("names the part that changes", () => {
    expect(nameChangeNote(saved, "Ару", "Касымова")).toBe("firstNameWillChange");
    expect(nameChangeNote(saved, "Аружан", "Нурлановна")).toBe("lastNameWillChange");
    expect(nameChangeNote(saved, "Ару", "Нурлановна")).toBe("fullNameWillChange");
  });

  it("says nothing when the profile had no name yet", () => {
    expect(nameChangeNote({ firstName: "", lastName: "" }, "Аружан", "Касымова")).toBeNull();
    expect(nameChangeNote(undefined, "Аружан", "Касымова")).toBeNull();
  });
});
