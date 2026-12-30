import { describe, expect, it } from "vitest";
import { sellerAccountTypeFor, sessionAccountType } from "../../supabase/functions/_shared/sellerMode";

// Ticket: a new seller profile «Преподаватель», next to «Курсы и коучинг».
describe("the mode of a new seller account", () => {
  it("is a teacher only when the seller picked «Преподаватель»", () => {
    expect(sellerAccountTypeFor("creator", "tutor")).toBe("tutor");
  });

  it("stays courses for «Курсы и коучинг» and for anything unexpected", () => {
    expect(sellerAccountTypeFor("creator")).toBe("course_creator");
    expect(sellerAccountTypeFor("creator", "courses")).toBe("course_creator");
    expect(sellerAccountTypeFor("creator", "admin")).toBe("course_creator");
  });

  it("is a school for a school, and nothing for a buyer", () => {
    expect(sellerAccountTypeFor("school", "tutor")).toBe("online_school");
    expect(sellerAccountTypeFor("buyer", "tutor")).toBeNull();
  });
});

describe("the mode a session reports", () => {
  it("keeps the teacher and the school", () => {
    expect(sessionAccountType("tutor")).toBe("tutor");
    expect(sessionAccountType("online_school")).toBe("online_school");
  });

  it("reads anything else as courses, and no account as none", () => {
    expect(sessionAccountType("course_creator")).toBe("course_creator");
    expect(sessionAccountType("weird")).toBe("course_creator");
    expect(sessionAccountType(null)).toBeNull();
  });
});
