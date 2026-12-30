import { describe, expect, it } from "vitest";
import { createProfileRequest, sellerModeOf } from "./sellerModeClient";

// Ticket: «Преподаватель» is a new seller profile, next to «Курсы и коучинг».
describe("the seller mode of a profile", () => {
  it("is a teacher, a school or courses, by its account", () => {
    expect(sellerModeOf("tutor")).toBe("tutor");
    expect(sellerModeOf("online_school")).toBe("school");
    expect(sellerModeOf("course_creator")).toBe("courses");
    expect(sellerModeOf(null)).toBe("courses");
  });
});

describe("creating a profile from the role picker", () => {
  it("asks the server for a seller profile in teacher mode for «Преподаватель»", () => {
    expect(createProfileRequest("tutor")).toEqual({ createType: "creator", sellerMode: "tutor" });
  });

  it("sends the other roles as they are", () => {
    expect(createProfileRequest("creator")).toEqual({ createType: "creator" });
    expect(createProfileRequest("buyer")).toEqual({ createType: "buyer" });
    expect(createProfileRequest(undefined)).toEqual({ createType: undefined });
  });
});
