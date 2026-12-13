import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AutoResizeTextarea } from "@/components/ui/AutoResizeTextarea";

// Customer report: a focused field had two outlines (a border and a translucent ring around
// it) whose corners did not match, and it flashed black before turning orange. The flash came
// from `transition-all`: focusing switches the outline to "2px solid transparent", and the
// browser faded its colour from the text colour (near black) to transparent over 200 ms.
describe("a focused text field", () => {
  const classes = () => {
    const { container } = render(<AutoResizeTextarea value="" onChange={() => {}} />);
    return container.querySelector("textarea")!.className;
  };

  it("has a single orange border and no second ring around it", () => {
    expect(classes()).toMatch(/focus-visible:border-primary/);
    expect(classes()).not.toMatch(/(^|\s)focus-visible:ring-(?!0\b)/);
  });

  it("animates only colours, never the shadow", () => {
    expect(classes()).toMatch(/\btransition-colors\b/);
    expect(classes()).not.toMatch(/\btransition-all\b/);
  });
});
