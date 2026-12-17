import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { calendarDayClass, calendarDayNumberClass } from "./calendarDay";
import DayDots from "./DayDots";
import { lessonDot } from "./lessonTone";

// Customer report: picking another day left today lit up as well, so two days looked chosen.
describe("a day in the schedule calendar", () => {
  const tokens = (classes: string) => classes.split(/\s+/);

  it("is lit only when it is the chosen day", () => {
    expect(tokens(calendarDayClass({ selected: true, today: false }))).toEqual(
      expect.arrayContaining(["bg-primary/15", "border-primary/40"]),
    );
  });

  it("does not light up just for being today; only its number is orange", () => {
    const classes = calendarDayClass({ selected: false, today: true });
    expect(classes).not.toMatch(/bg-primary|border-primary/);
    expect(calendarDayClass({ selected: false, today: true })).toBe(calendarDayClass({ selected: false, today: false }));
    expect(tokens(calendarDayNumberClass({ selected: false, today: true }))).toContain("text-primary");
    expect(tokens(calendarDayNumberClass({ selected: false, today: false }))).not.toContain("text-primary");
  });

  it("dims days outside the month", () => {
    expect(calendarDayClass({ selected: false, today: false, outside: true })).toMatch(/text-muted-foreground/);
  });
});

// Customer report: the gray dots were too dark, and the dots did not all look the same shape.
describe("lesson dots under a day", () => {
  it("draws gray dots light gray", () => {
    expect(lessonDot.free).toMatch(/bg-muted-foreground\/(2|3)\d/);
  });

  it("gives every dot the same size and round shape, whatever its colour", () => {
    const { container } = render(
      <DayDots dots={[{ id: "a", className: lessonDot.free }, { id: "b", className: lessonDot.partial }, { id: "c", className: lessonDot.full }]} />,
    );
    const dots = [...container.querySelectorAll("[data-dot]")];
    expect(dots).toHaveLength(3);
    const shape = (el: Element) => el.className.split(/\s+/).filter((c) => !c.startsWith("bg-") && !c.startsWith("dark:bg-")).sort().join(" ");
    expect(new Set(dots.map(shape)).size).toBe(1);
    expect(dots[0].className).toMatch(/\bshrink-0\b/);
    expect(dots[0].className).toMatch(/\brounded-full\b/);
  });
});
