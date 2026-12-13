import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AutoResizeTextarea } from "@/components/ui/AutoResizeTextarea";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

// Customer reports:
// - a focused field had two outlines (a border and a translucent ring around it) whose corners
//   did not match, and it flashed black before turning orange. The flash came from
//   `transition-all`: focusing switches the outline to "2px solid transparent", and the browser
//   faded its colour from the text colour (near black) to transparent over 200 ms;
// - the tester, on Windows: the phone number field under «Способ оплаты» got a thick outline,
//   bigger than the field itself — a 2px ring drawn 2px outside the border (`ring-offset-2`).
const fields = {
  AutoResizeTextarea: () => render(<AutoResizeTextarea value="" onChange={() => {}} />).container.querySelector("textarea")!,
  Input: () => render(<Input />).container.querySelector("input")!,
  Textarea: () => render(<Textarea />).container.querySelector("textarea")!,
};

describe.each(Object.entries(fields))("a focused %s", (_, field) => {
  const classes = () => field().className;

  it("has a single orange border and no second ring around it", () => {
    expect(classes()).toMatch(/focus-visible:border-primary/);
    // ring-<width> or ring-offset-<n> would draw a second outline; a ring colour alone draws nothing.
    expect(classes()).not.toMatch(/focus-visible:ring-(\d|inset|offset-[1-9])/);
  });

  it("animates only colours, never the outline or shadow", () => {
    expect(classes()).toMatch(/\btransition-colors\b/);
    expect(classes()).not.toMatch(/\btransition-all\b/);
  });

  it("keeps its fill inside the border, so the corners match the sides", () => {
    expect(classes()).toMatch(/\bbg-clip-padding\b/);
  });
});
