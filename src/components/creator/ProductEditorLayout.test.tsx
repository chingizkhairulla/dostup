import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import ProductEditorLayout from "@/components/creator/ProductEditorLayout";

function renderLayout() {
  return render(
    <ProductEditorLayout
      title={<span>Создание продукта</span>}
      footer={<button type="button">Сохранить</button>}
    >
      <form data-testid="product-form">
        <input aria-label="Название" />
      </form>
    </ProductEditorLayout>,
  );
}

const scrollArea = () => screen.getByTestId("product-form").closest(".overflow-y-auto") as HTMLElement;

describe("ProductEditorLayout", () => {
  it("shows the title, the form and the save button without a preview", () => {
    const { container } = renderLayout();

    expect(screen.getByText("Создание продукта")).toBeInTheDocument();
    expect(screen.getByTestId("product-form")).toBeInTheDocument();
    expect(container.querySelector("iframe")).toBeNull();
    expect(screen.queryByText("Предпросмотр")).not.toBeInTheDocument();
  });

  it("keeps the save button outside the scrolling area, so it cannot scroll away", () => {
    renderLayout();

    expect(scrollArea().contains(screen.getByRole("button", { name: "Сохранить" }))).toBe(false);
  });

  it("centres the sections with auto margins and never by justifying the scrolling container", () => {
    renderLayout();

    expect(screen.getByTestId("product-form").parentElement?.className).toMatch(/\bmy-auto\b/);
    expect(scrollArea().className).not.toMatch(/justify-center|content-center/);
  });

  it("fills the window, so the save button sits at its bottom", () => {
    const { container } = renderLayout();

    expect((container.firstElementChild as HTMLElement).className).toMatch(/\bflex-1\b/);
    expect(scrollArea().className).toMatch(/\bflex-1\b/);
  });
});
