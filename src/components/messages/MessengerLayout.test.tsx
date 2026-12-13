import { render, screen } from "@testing-library/react";
import { MessagesSquare } from "lucide-react";
import { describe, expect, it } from "vitest";
import { LanguageProvider } from "@/contexts/LanguageContext";
import MessengerLayout from "@/components/messages/MessengerLayout";

const categories = [
  {
    key: "personal",
    label: "Личные",
    icon: MessagesSquare,
    items: [
      { id: "a", title: "Айгерим" },
      { id: "b", title: "Болат" },
    ],
  },
];

const rowOf = (title: string) => screen.getByText(title).closest("button")!;
const tokens = (el: Element) => el.className.split(/\s+/);

// Customer report: on a phone, leaving a chat brings back the list with that chat still
// painted orange. The phone shows one pane at a time, so the open chat is marked on wider
// screens only (Tailwind `md:`, where both panes are visible side by side).
describe("the open chat in the list", () => {
  it("is marked only on wider screens", () => {
    render(
      <LanguageProvider>
        <MessengerLayout categories={categories} selectedId="a" onSelect={() => {}} />
      </LanguageProvider>,
    );

    const open = tokens(rowOf("Айгерим"));
    expect(open).toContain("md:bg-primary/10");
    expect(open).not.toContain("bg-primary/10");
    expect(tokens(screen.getByText("Айгерим"))).not.toContain("text-primary");
  });

  it("looks like any other chat on a phone", () => {
    render(
      <LanguageProvider>
        <MessengerLayout categories={categories} selectedId="a" onSelect={() => {}} />
      </LanguageProvider>,
    );

    const phoneOnly = (el: Element) => tokens(el).filter((t) => !t.startsWith("md:")).sort();
    expect(phoneOnly(rowOf("Айгерим"))).toEqual(phoneOnly(rowOf("Болат")));
  });
});
