import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/contexts/LanguageContext";
import LessonCard, { LessonFillLabel } from "./LessonCard";

const wrap = (ui: React.ReactNode) => render(<LanguageProvider>{ui}</LanguageProvider>);

// Mockup «Перенос уроков», step 6: only the label is coloured, by how full the lesson is.
describe("the fill label on a lesson", () => {
  it.each([
    [0, 1, "red"],
    [2, 10, "orange"],
    [1, 1, "green"],
  ])("%i of %i is %s", (booked, capacity, colour) => {
    wrap(<LessonFillLabel isGroup={capacity > 1} booked={booked} capacity={capacity} />);
    const label = screen.getByText(new RegExp(`${booked}/${capacity}`));
    expect(label.className).toMatch(new RegExp(`bg-${colour}-50`));
    expect(label.className).toMatch(new RegExp(`text-${colour}-(600|700)`));
    expect(label.className).toMatch(/rounded-full/);
  });
});

// Ticket: the seller's cross asks «Точно отменить занятие?» with a single «Да»;
// a click outside closes it.
describe("cancelling a lesson from its card", () => {
  const card = (onDelete = vi.fn()) => {
    wrap(
      <LessonCard
        timeLabel="18:00 – 19:00"
        isGroup={false}
        capacity={1}
        onDelete={onDelete}
        deleteLabel="Отменить занятие"
        confirmDelete
      />,
    );
    return onDelete;
  };

  it("asks first and does nothing on the cross alone", async () => {
    const onDelete = card();
    await userEvent.click(screen.getByRole("button", { name: "Отменить занятие" }));

    expect(await screen.findByText("Точно отменить занятие?")).toBeVisible();
    expect(screen.getByRole("button", { name: "Да" })).toBeVisible();
    expect(screen.queryByRole("button", { name: /Отмена|Нет/ })).not.toBeInTheDocument();
    expect(onDelete).not.toHaveBeenCalled();
  });

  it("cancels on «Да»", async () => {
    const onDelete = card();
    await userEvent.click(screen.getByRole("button", { name: "Отменить занятие" }));
    await userEvent.click(await screen.findByRole("button", { name: "Да" }));

    expect(onDelete).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByText("Точно отменить занятие?")).not.toBeInTheDocument());
  });

  it("closes on a click outside, without cancelling", async () => {
    const onDelete = card();
    await userEvent.click(screen.getByRole("button", { name: "Отменить занятие" }));
    await screen.findByText("Точно отменить занятие?");
    await userEvent.click(document.body);

    await waitFor(() => expect(screen.queryByText("Точно отменить занятие?")).not.toBeInTheDocument());
    expect(onDelete).not.toHaveBeenCalled();
  });

  it("keeps the old one-click cross where no confirmation is asked for", async () => {
    const onDelete = vi.fn();
    wrap(<LessonCard timeLabel="18:00 – 19:00" isGroup={false} capacity={1} onDelete={onDelete} deleteLabel="Отменить запись" />);
    await userEvent.click(screen.getByRole("button", { name: "Отменить запись" }));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });
});
