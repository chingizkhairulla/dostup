import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { LanguageProvider } from "@/contexts/LanguageContext";
import TrialSettings, { emptyTrial, isDefaultTrialText, type TrialValue } from "./TrialSettings";

const Harness = ({ mode, initial }: { mode: "courses" | "tutor"; initial?: Partial<TrialValue> }) => {
  const [value, setValue] = useState<TrialValue>({ ...emptyTrial(mode), ...initial });
  return (
    <LanguageProvider>
      <TrialSettings value={value} onChange={setValue} sellerMode={mode} />
      <output data-testid="mode">{value.mode}</output>
    </LanguageProvider>
  );
};

afterEach(() => localStorage.clear());

// Ticket: «Курсы и коучинг» — «Период» first, then «Консультация»; «Преподаватель» — one trial lesson.
describe("free trial in «Курсы и коучинг»", () => {
  it("starts on «Период» and offers «Консультация» second, with its own description", async () => {
    localStorage.setItem("language", "ru");
    render(<Harness mode="courses" />);
    expect(screen.getByText("Бесплатный пробный")).toBeVisible();
    await userEvent.click(screen.getByRole("switch"));
    const options = screen.getAllByRole("radio");
    expect(options.map((o) => o.querySelector("span.font-semibold")?.textContent)).toEqual(["Период времени", "Консультация"]);
    expect(options[0]).toHaveAttribute("aria-checked", "true");
    expect(options[1]).toHaveTextContent(
      "Люди могут оплатить только после консультации и с вашего одобрения. Подходит для продуктов с ограниченным набором покупателей",
    );
    await userEvent.click(options[1]);
    expect(screen.getByDisplayValue("Записаться на пробную консультацию")).toBeVisible();
  });

  it("shows an old «урок» trial as «Консультация»", () => {
    localStorage.setItem("language", "ru");
    render(<Harness mode="courses" initial={{ enabled: true, mode: "lesson" }} />);
    expect(screen.getByRole("radio", { name: /Консультация/ })).toHaveAttribute("aria-checked", "true");
  });
});

describe("free trial in «Преподаватель»", () => {
  it("is one switch «Бесплатный пробный урок»; on, it shows the description and the button text", async () => {
    localStorage.setItem("language", "ru");
    render(<Harness mode="tutor" />);
    expect(screen.getByText("Бесплатный пробный урок")).toBeVisible();
    expect(screen.queryByText(/Люди могут оплатить/)).toBeNull();
    await userEvent.click(screen.getByRole("switch"));
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
    expect(
      screen.getByText(
        "Люди могут оплатить только после пробного урока и с вашего разрешения. Подходит для продуктов с ограниченным набором учеников",
      ),
    ).toBeVisible();
    expect(screen.getByDisplayValue("Записаться на пробный урок")).toBeVisible();
    expect(screen.getByTestId("mode")).toHaveTextContent("lesson");
  });

  it("turns an old «период» trial into the trial lesson", () => {
    localStorage.setItem("language", "ru");
    render(<Harness mode="tutor" initial={{ enabled: true, mode: "period" }} />);
    expect(screen.getByTestId("mode")).toHaveTextContent("lesson");
  });
});

describe("default trial texts", () => {
  it("count the consultation default in every language as untouched", () => {
    expect(isDefaultTrialText("Записаться на пробную консультацию")).toBe(true);
    expect(isDefaultTrialText("Book a trial consultation")).toBe(true);
    expect(isDefaultTrialText("Записаться на пробный урок")).toBe(true);
    expect(isDefaultTrialText("Мой текст")).toBe(false);
  });
});
