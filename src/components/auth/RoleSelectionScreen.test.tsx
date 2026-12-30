import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { LanguageProvider } from "@/contexts/LanguageContext";
import RoleSelectionScreen from "./RoleSelectionScreen";
import { profileRoleLabel } from "@/components/layout/ProfileAccountRows";
import { translate } from "@/lib/translations";

const wrap = (ui: React.ReactNode) => render(<LanguageProvider>{ui}</LanguageProvider>);

// Ticket: the role window gets «Преподаватель» at the bottom, new texts, title «Выбрать роль».
describe("the role picker", () => {
  it("is titled «Выбрать роль»", () => {
    wrap(<RoleSelectionScreen onSelect={vi.fn()} types={["buyer", "creator", "tutor"]} />);
    expect(screen.getByText("Выбрать роль")).toBeVisible();
  });

  it("offers «Преподаватель» below «Курсы и коучинг», with their new descriptions", () => {
    wrap(<RoleSelectionScreen onSelect={vi.fn()} types={["creator", "tutor"]} />);
    const options = screen.getAllByRole("button");
    expect(options.map((o) => within(o).getByRole("heading").textContent)).toEqual(["Курсы и коучинг", "Преподаватель"]);
    expect(options[0]).toHaveTextContent(
      "Для проведения консультаций, а также продажи курсов, абонементов, подписок, книг и других цифровых продуктов",
    );
    expect(options[1]).toHaveTextContent(
      "Для проведения онлайн и офлайн уроков с учениками: автоматические напоминания, перенос уроков и многое другое",
    );
  });

  it("gives «Преподаватель» a graduation cap, drawn like the book of «Курсы и коучинг»", () => {
    wrap(<RoleSelectionScreen onSelect={vi.fn()} types={["creator", "tutor"]} />);
    const [courses, tutor] = screen.getAllByRole("button");
    expect(tutor.querySelector("svg.lucide-graduation-cap")).not.toBeNull();
    expect(tutor.querySelector("svg")!.getAttribute("class")).toBe(courses.querySelector("svg")!.getAttribute("class")!.replace("lucide-book-open", "lucide-graduation-cap"));
  });

  it("reports «tutor» when «Преподаватель» is picked", async () => {
    const onSelect = vi.fn();
    wrap(<RoleSelectionScreen onSelect={onSelect} types={["creator", "tutor"]} />);
    await userEvent.click(screen.getByRole("button", { name: /Преподаватель/ }));
    expect(onSelect).toHaveBeenCalledWith("tutor");
  });
});

describe("the label under a profile's name", () => {
  const t = (key: string) => translate("ru", key as never);
  it("says «Преподаватель» for a teacher profile", () => {
    expect(profileRoleLabel({ id: "p", type: "creator", displayName: "Анна", accountType: "tutor" }, t)).toBe("Преподаватель");
  });
  it("keeps «Курсы и коучинг» and «Покупатель»", () => {
    expect(profileRoleLabel({ id: "p", type: "creator", displayName: "Анна", accountType: "course_creator" }, t)).toBe("Курсы и коучинг");
    expect(profileRoleLabel({ id: "p", type: "creator", displayName: "Анна" }, t)).toBe("Курсы и коучинг");
    expect(profileRoleLabel({ id: "p", type: "buyer", displayName: "Анна" }, t)).toBe("Покупатель");
  });
});
