import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { calendarDayClass, calendarDayNumberClass } from "./calendarDay";
import DayDots from "./DayDots";
import { lessonDot } from "./lessonTone";

// The date sits in a circle: light orange for the chosen day, gray for today.
describe("a day in the schedule calendar", () => {
  const tokens = (classes: string) => classes.split(/\s+/);

  it("circles the chosen day in light orange, today included", () => {
    for (const today of [false, true]) {
      expect(tokens(calendarDayNumberClass({ selected: true, today }))).toEqual(expect.arrayContaining(["rounded-full", "bg-primary/20"]));
    }
  });

  it("circles today in gray, so it does not look chosen", () => {
    const classes = calendarDayNumberClass({ selected: false, today: true });
    expect(tokens(classes)).toContain("bg-muted-foreground/15");
    expect(classes).not.toMatch(/primary/);
    expect(calendarDayNumberClass({ selected: false, today: false })).not.toMatch(/bg-/);
  });

  it("dims days outside the month", () => {
    expect(calendarDayClass({ outside: true })).toMatch(/text-muted-foreground/);
  });
});

// Light colours for lessons going on or ahead, gray for finished ones; all dots the same shape.
describe("lesson dots under a day", () => {
  it("is light red, orange or green, and light gray once the lesson is over", () => {
    expect(lessonDot.free).toMatch(/bg-red-300/);
    expect(lessonDot.partial).toMatch(/bg-orange-300/);
    expect(lessonDot.full).toMatch(/bg-green-300/);
    expect(lessonDot.past).toMatch(/bg-muted-foreground\/(2|3)\d/);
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
