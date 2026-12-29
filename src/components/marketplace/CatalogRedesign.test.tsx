import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LanguageProvider } from "@/contexts/LanguageContext";
import FormatSelector from "@/components/marketplace/FormatSelector";
import CatalogFilterRow from "@/components/marketplace/CatalogFilterRow";
import CatalogFiltersPanel, { countActiveCatalogFilters } from "@/components/marketplace/CatalogFiltersPanel";
import SubcategoryModal from "@/components/marketplace/SubcategoryModal";
import TopicModal from "@/components/marketplace/TopicModal";
import CategoryMenu from "@/components/marketplace/CategoryMenu";
import { resolveTopicForSubcategory, type CatalogCategory } from "@/lib/catalog";

const isMobileMock = vi.hoisted(() => vi.fn(() => false));

vi.mock("@/hooks/use-mobile", () => ({
  useIsMobile: isMobileMock,
}));

const sampleCategories: CatalogCategory[] = [
  {
    id: "1",
    slug: "lessons",
    name_ru: "Уроки",
    name_kk: "Сабақтар",
    emoji: "🧑‍🏫",
    sort_order: 1,
    product_count: 5,
    purchase_count: 10,
    subcategories: [
      { id: "s1", slug: "individual", emoji: "👤", name_ru: "Индивидуально", name_kk: "Жеке", sort_order: 1, product_count: 3 },
      { id: "s2", slug: "group", emoji: "👥", name_ru: "В группе", name_kk: "Топта", sort_order: 2, product_count: 2 },
    ],
    topics: [
      { name: "🇬🇧 Английский", normalized_name: "английский", product_count: 3, purchase_count: 6, newest_at: "2026-12-01T00:00:00Z" },
      { name: "🇰🇿 ЕНТ", normalized_name: "ент", product_count: 2, purchase_count: 4, newest_at: "2026-12-02T00:00:00Z" },
    ],
  },
];

describe("catalog redesign UI", () => {
  it("counts only price filter for the badge, never sorting", () => {
    expect(countActiveCatalogFilters({ minPrice: null, maxPrice: null, minBound: 0, maxBound: 10000 })).toBe(0);
    expect(countActiveCatalogFilters({ minPrice: 0, maxPrice: 10000, minBound: 0, maxBound: 10000 })).toBe(0);
    expect(countActiveCatalogFilters({ minPrice: 1000, maxPrice: null, minBound: 0, maxBound: 10000 })).toBe(1);
    expect(countActiveCatalogFilters({ minPrice: null, maxPrice: 5000, minBound: 0, maxBound: 10000 })).toBe(1);
  });

  it("renders FormatSelector with default Any and allows selecting Online/Offline", () => {
    const onChange = vi.fn();
    localStorage.setItem("language", "ru");
    render(
      <LanguageProvider>
        <FormatSelector value="any" onChange={onChange} />
      </LanguageProvider>,
    );
    const trigger = screen.getByRole("button", { name: /Формат:/i });
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("option", { name: /Онлайн/i }));
    expect(onChange).toHaveBeenCalledWith("online");
  });

  it("renders More button without chevron and uses titles without Все", () => {
    localStorage.setItem("language", "ru");
    render(
      <LanguageProvider>
        <CategoryMenu
          categories={sampleCategories}
          selectedCategorySlug="lessons"
          selectedSubcategorySlug=""
          selectedTopic=""
          onSelect={vi.fn()}
        />
      </LanguageProvider>,
    );
    const btn = screen.getByRole("button", { name: "Ещё" });
    expect(btn.querySelector("svg")).toBeNull();
    fireEvent.click(btn);
    expect(screen.getAllByText("Категории").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Подкатегории")).toBeInTheDocument();
    expect(screen.getByText("Темы")).toBeInTheDocument();
    expect(screen.queryByText("Все категории")).toBeNull();

    fireEvent.mouseEnter(screen.getByRole("option", { name: /В группе/i }));
    expect(screen.getByText("Подкатегории")).toBeInTheDocument();
    expect(screen.getByText("Темы")).toBeInTheDocument();
    expect(screen.getByRole("dialog").querySelector(".grid-cols-3")).not.toBeNull();
  });

  it("filters grouped topics in TopicModal and uses dimming without blur", () => {
    localStorage.setItem("language", "ru");
    const onSelect = vi.fn();
    const onOpenChange = vi.fn();
    render(
      <LanguageProvider>
        <TopicModal
          open
          onOpenChange={onOpenChange}
          categorySlug="lessons"
          topics={sampleCategories[0].topics!}
          selectedTopic=""
          onSelect={onSelect}
        />
      </LanguageProvider>,
    );
    expect(screen.getByText("Языки")).toBeInTheDocument();
    expect(screen.getByText("Экзамены")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("Найти"), { target: { value: "ЕНТ" } });
    expect(screen.queryByText("Языки")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /ЕНТ/i }));
    expect(onSelect).toHaveBeenCalledWith("🇰🇿 ЕНТ");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("keeps two thumbs when price range is narrowed to minimum and allows widening back", () => {
    localStorage.setItem("language", "ru");
    const onPriceChange = vi.fn();
    const { rerender } = render(
      <LanguageProvider>
        <CatalogFiltersPanel
          sort="best"
          onSortChange={vi.fn()}
          minBound={0}
          maxBound={10000}
          hasProducts
          minPrice={0}
          maxPrice={0}
          onPriceChange={onPriceChange}
        />
      </LanguageProvider>,
    );
    expect(screen.getByTestId("filters-count-badge")).toHaveTextContent("1");
    fireEvent.click(screen.getByRole("button", { name: /Фильтры/i }));
    expect(screen.getAllByRole("slider")).toHaveLength(2);

    const toInput = screen.getByLabelText("до");
    fireEvent.change(toInput, { target: { value: "10000" } });
    fireEvent.blur(toInput);
    expect(onPriceChange).toHaveBeenCalledWith(null, null);

    rerender(
      <LanguageProvider>
        <CatalogFiltersPanel
          sort="best"
          onSortChange={vi.fn()}
          minBound={0}
          maxBound={10000}
          hasProducts
          minPrice={null}
          maxPrice={null}
          onPriceChange={onPriceChange}
        />
      </LanguageProvider>,
    );
    expect(screen.queryByTestId("filters-count-badge")).toBeNull();
  });

  const programsCategory: CatalogCategory = {
    id: "p1",
    slug: "programs",
    name_ru: "Программы",
    name_kk: "Бағдарламалар",
    emoji: "📋",
    sort_order: 1,
    product_count: 5,
    purchase_count: 10,
    subcategories: [
      { id: "w", slug: "workouts", emoji: "🏋️", name_ru: "Тренировки", name_kk: "Жаттығулар", sort_order: 1, product_count: 2 },
      { id: "n", slug: "nutrition", emoji: "🥗", name_ru: "Питание", name_kk: "Тамақтану", sort_order: 2, product_count: 2 },
      { id: "e", slug: "education", emoji: "🎓", name_ru: "Обучение", name_kk: "Оқыту", sort_order: 3, product_count: 1 },
    ],
    topics: [],
  };

  const filterRow = (category: CatalogCategory, subcategorySlug: string, topic = "") => (
    <LanguageProvider>
      <CatalogFilterRow
        categories={[category]}
        categorySlug={category.slug}
        subcategorySlug={subcategorySlug}
        topic={topic}
        sort="best"
        minBound={0}
        maxBound={10000}
        hasPriceProducts
        minPrice={null}
        maxPrice={null}
        onSubcategoryChange={vi.fn()}
        onTopicChange={vi.fn()}
        onSortChange={vi.fn()}
        onPriceChange={vi.fn()}
      />
    </LanguageProvider>
  );

  const groupLabels = (index: number) =>
    Array.from(screen.getAllByRole("group")[index].querySelectorAll("button")).map((el) => el.textContent);

  it("keeps subcategories and topics in place without a dropdown when all of them fit", () => {
    isMobileMock.mockReturnValue(false);
    localStorage.setItem("language", "ru");
    const { rerender, unmount } = render(filterRow(programsCategory, ""));
    const order = ["🏋️Тренировки", "🥗Питание", "🎓Обучение"];
    expect(groupLabels(0)).toEqual(order);
    expect(screen.queryByRole("button", { name: "Подкатегории" })).toBeNull();
    expect(screen.getByText("Подкатегории").parentElement?.querySelector("svg")).not.toBeNull();

    rerender(filterRow(programsCategory, "education"));
    expect(groupLabels(0)).toEqual(order);

    unmount();
    const topics = render(filterRow(sampleCategories[0], ""));
    const topicOrder = groupLabels(1);
    expect(screen.queryByRole("button", { name: "Темы" })).toBeNull();
    topics.rerender(filterRow(sampleCategories[0], "", "🇰🇿 ЕНТ"));
    expect(groupLabels(1)).toEqual(topicOrder);
  });

  it("moves the selected subcategory first and shows a dropdown when they do not fit", async () => {
    isMobileMock.mockReturnValue(false);
    localStorage.setItem("language", "ru");
    const scrollWidth = vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(500);
    const clientWidth = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(200);
    try {
      render(filterRow(programsCategory, "education"));
      await waitFor(() => expect(groupLabels(0)).toEqual(["🎓Обучение", "🏋️Тренировки", "🥗Питание"]));
      fireEvent.click(screen.getByRole("button", { name: "Подкатегории" }));
      expect(screen.getByRole("dialog")).toBeInTheDocument();
    } finally {
      scrollWidth.mockRestore();
      clientWidth.mockRestore();
    }
  });

  it("keeps the filters label on mobile after choosing a subcategory that fits", async () => {
    isMobileMock.mockReturnValue(true);
    localStorage.setItem("language", "ru");
    render(filterRow(programsCategory, "workouts"));
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(screen.getByText("Фильтры")).toBeInTheDocument();
    isMobileMock.mockReturnValue(false);
  });

  it("opens dialogs with a fade only and the site scrollbar", () => {
    isMobileMock.mockReturnValue(false);
    render(
      <LanguageProvider>
        <TopicModal
          open
          onOpenChange={vi.fn()}
          categorySlug="lessons"
          topics={sampleCategories[0].topics!}
          selectedTopic=""
          onSelect={vi.fn()}
        />
      </LanguageProvider>,
    );
    const dialog = screen.getByRole("dialog");
    expect(dialog.className).toContain("fade-in-0");
    expect(dialog.className).not.toContain("zoom-");
    expect(dialog).toHaveClass("editor-scroll");
  });

  it("shows arrows on desktop CategoryMenu only for categories with nested items", () => {
    isMobileMock.mockReturnValue(false);
    localStorage.setItem("language", "ru");
    const plainCategory: CatalogCategory = {
      ...programsCategory,
      id: "g1",
      slug: "guides",
      name_ru: "Гайды",
      emoji: "📄",
      subcategories: [],
    };
    render(
      <LanguageProvider>
        <CategoryMenu
          categories={[programsCategory, plainCategory]}
          selectedCategorySlug=""
          selectedSubcategorySlug=""
          selectedTopic=""
          onSelect={vi.fn()}
        />
      </LanguageProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Ещё" }));
    expect(screen.getByRole("option", { name: /Программы/ }).querySelector("svg")).not.toBeNull();
    expect(screen.getByRole("option", { name: /Гайды/ }).querySelector("svg")).toBeNull();
  });

  const lessonsWithTopics: CatalogCategory = {
    ...sampleCategories[0],
    topics: sampleCategories[0].topics!.map((item) => ({
      ...item,
      by_subcategory: { individual: { product_count: 1, purchase_count: 1, newest_at: item.newest_at } },
    })),
  };

  const StatefulMenu = ({ onSelect }: { onSelect: (...args: string[]) => void }) => {
    const [selected, setSelected] = useState(["", "", ""]);
    return (
      <LanguageProvider>
        <CategoryMenu
          categories={[programsCategory, lessonsWithTopics]}
          selectedCategorySlug={selected[0]}
          selectedSubcategorySlug={selected[1]}
          selectedTopic={selected[2]}
          onSelect={(...args) => {
            onSelect(...args);
            setSelected(args);
          }}
        />
      </LanguageProvider>
    );
  };

  it("opens nested columns on desktop only after a click and keeps every item in place", () => {
    isMobileMock.mockReturnValue(false);
    localStorage.setItem("language", "ru");
    const onSelect = vi.fn();
    render(<StatefulMenu onSelect={onSelect} />);
    fireEvent.click(screen.getByRole("button", { name: "Ещё" }));
    const lessons = () => screen.getByRole("option", { name: /Уроки/ });

    fireEvent.mouseEnter(lessons());
    fireEvent.focus(lessons());
    expect(screen.queryByRole("option", { name: /Индивидуально/ })).toBeNull();

    fireEvent.click(lessons());
    expect(onSelect).toHaveBeenLastCalledWith("lessons", "", "");
    const individual = screen.getByRole("option", { name: /Индивидуально/ });
    expect(individual.querySelector("svg")).not.toBeNull();
    expect(screen.getByRole("option", { name: /В группе/ }).querySelector("svg")).toBeNull();
    expect(screen.queryByPlaceholderText("Найти")).toBeNull();

    fireEvent.click(individual);
    expect(onSelect).toHaveBeenLastCalledWith("lessons", "individual", "");
    expect(screen.getByText("Языки")).toBeInTheDocument();
    expect(screen.getAllByRole("option").map((el) => el.textContent)).toEqual([
      "📋Программы",
      "🧑‍🏫Уроки",
      "👤Индивидуально",
      "👥В группе",
    ]);

    fireEvent.change(screen.getByPlaceholderText("Найти"), { target: { value: "ЕНТ" } });
    expect(screen.queryByText("Языки")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /ЕНТ/ }));
    expect(onSelect).toHaveBeenLastCalledWith("lessons", "individual", "🇰🇿 ЕНТ");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("shows only subcategories and grouped topics on mobile steps", async () => {
    isMobileMock.mockReturnValue(true);
    localStorage.setItem("language", "ru");
    const onSelect = vi.fn();
    render(<StatefulMenu onSelect={onSelect} />);
    fireEvent.click(screen.getByRole("button", { name: "Ещё" }));
    fireEvent.click(screen.getByRole("button", { name: /Уроки/ }));
    expect(screen.queryByRole("button", { name: /Уроки/ })).toBeNull();
    await waitFor(() => expect(onSelect).toHaveBeenLastCalledWith("lessons", "", ""));

    const individual = screen.getByRole("button", { name: /Индивидуально/ });
    expect(individual.className).not.toMatch(/(^|\s)hover:bg/);
    fireEvent.click(individual);
    expect(screen.queryByRole("button", { name: /Индивидуально/ })).toBeNull();
    expect(screen.getByText("Языки")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Найти")).toBeInTheDocument();
    await waitFor(() => expect(onSelect).toHaveBeenLastCalledWith("lessons", "individual", ""));

    fireEvent.click(screen.getByRole("button", { name: /Английский/ }));
    expect(onSelect).toHaveBeenLastCalledWith("lessons", "individual", "🇬🇧 Английский");
    isMobileMock.mockReturnValue(false);
  });

  it("commits mobile CategoryMenu selection without calling history.back", () => {
    isMobileMock.mockReturnValue(true);
    localStorage.setItem("language", "ru");
    const backSpy = vi.spyOn(window.history, "back").mockImplementation(() => {});
    const onSelect = vi.fn();

    render(
      <LanguageProvider>
        <CategoryMenu
          categories={[
            {
              ...sampleCategories[0],
              id: "c-no-sub",
              slug: "guides",
              name_ru: "Гайды",
              name_kk: "Нұсқаулықтар",
              subcategories: [],
              topics: [],
            },
          ]}
          selectedCategorySlug=""
          selectedSubcategorySlug=""
          selectedTopic=""
          onSelect={onSelect}
        />
      </LanguageProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Ещё" }));
    expect(screen.getByRole("dialog").className).not.toContain("slide-in-from-left-1/2");
    fireEvent.click(screen.getByRole("button", { name: /Гайды/i }));

    expect(onSelect).toHaveBeenCalledWith("guides", "", "");
    expect(backSpy).not.toHaveBeenCalled();

    backSpy.mockRestore();
    isMobileMock.mockReturnValue(false);
  });

  it("renders mobile TopicModal as a bottom sheet dialog without vaul and keeps filtering", () => {
    isMobileMock.mockReturnValue(true);
    localStorage.setItem("language", "ru");
    const onSelect = vi.fn();
    const onOpenChange = vi.fn();

    render(
      <LanguageProvider>
        <TopicModal
          open
          onOpenChange={onOpenChange}
          categorySlug="lessons"
          topics={sampleCategories[0].topics!}
          selectedTopic=""
          onSelect={onSelect}
        />
      </LanguageProvider>,
    );

    const dialog = screen.getByRole("dialog");
    expect(dialog).toBeInTheDocument();
    expect(dialog.parentElement?.querySelector(".bg-black\\/50")).not.toBeNull();
    const search = screen.getByPlaceholderText("Найти");
    fireEvent.change(search, { target: { value: "ЕНТ" } });
    expect(screen.queryByText("Языки")).toBeNull();
    expect(screen.getByRole("button", { name: /ЕНТ/i })).toBeInTheDocument();

    fireEvent.change(search, { target: { value: "несуществующаятема" } });
    expect(screen.getByText("Ничего не найдено")).toBeInTheDocument();
    expect(dialog.className).toContain("h-[82dvh]");
    isMobileMock.mockReturnValue(false);
  });

  it("clamps mobile TopicModal height to compact visualViewport and keeps desktop height fixed", () => {
    isMobileMock.mockReturnValue(true);
    localStorage.setItem("language", "ru");
    const origInnerHeight = window.innerHeight;
    const origVisualViewport = window.visualViewport;
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 740 });
    Object.defineProperty(window, "visualViewport", {
      configurable: true,
      value: {
        height: 220,
        offsetTop: 0,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      },
    });

    const { unmount } = render(
      <LanguageProvider>
        <TopicModal
          open
          onOpenChange={vi.fn()}
          categorySlug="lessons"
          topics={sampleCategories[0].topics!}
          selectedTopic=""
          onSelect={vi.fn()}
        />
      </LanguageProvider>,
    );

    const mobileDialog = screen.getByRole("dialog");
    expect(mobileDialog.style.height).toBe("220px");
    expect(mobileDialog.style.bottom).toBe("520px");
    fireEvent.change(screen.getByPlaceholderText("Найти"), { target: { value: "zzzzz" } });
    expect(screen.getByText("Ничего не найдено")).toBeInTheDocument();
    expect(mobileDialog.style.height).toBe("220px");
    unmount();

    Object.defineProperty(window, "innerHeight", { configurable: true, value: origInnerHeight });
    Object.defineProperty(window, "visualViewport", { configurable: true, value: origVisualViewport });

    isMobileMock.mockReturnValue(false);
    render(
      <LanguageProvider>
        <TopicModal
          open
          onOpenChange={vi.fn()}
          categorySlug="lessons"
          topics={sampleCategories[0].topics!}
          selectedTopic=""
          onSelect={vi.fn()}
        />
      </LanguageProvider>,
    );
    const desktopDialog = screen.getByRole("dialog");
    fireEvent.change(screen.getByPlaceholderText("Найти"), { target: { value: "zzzzz" } });
    expect(screen.getByText("Ничего не найдено")).toBeInTheDocument();
    expect(desktopDialog.querySelector(".h-\\[480px\\]")).not.toBeNull();
  });

  it("places desktop CatalogFiltersPanel above trigger when below overflows and commits price on Escape", () => {
    isMobileMock.mockReturnValue(false);
    localStorage.setItem("language", "ru");
    const origInnerHeight = window.innerHeight;
    const origInnerWidth = window.innerWidth;
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 800 });
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1280 });

    const onPriceChange = vi.fn();
    render(
      <LanguageProvider>
        <CatalogFiltersPanel
          sort="best"
          onSortChange={vi.fn()}
          minBound={0}
          maxBound={10000}
          hasProducts
          minPrice={null}
          maxPrice={null}
          onPriceChange={onPriceChange}
        />
      </LanguageProvider>,
    );

    const trigger = screen.getByRole("button", { name: /Фильтры/i });
    vi.spyOn(trigger, "getBoundingClientRect").mockReturnValue({
      x: 1140,
      y: 567,
      top: 567,
      bottom: 607,
      left: 1140,
      right: 1256,
      width: 116,
      height: 40,
      toJSON: () => ({}),
    });

    fireEvent.click(trigger);
    const dialog = screen.getByRole("dialog");
    expect(dialog.style.bottom).toBe("241px");
    expect(dialog.style.top).toBe("");
    expect(dialog.className).toContain("overflow-y-auto");
    expect(dialog.className).toContain("origin-bottom-right");

    const toInput = screen.getByLabelText("до");
    fireEvent.change(toInput, { target: { value: "5000" } });
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onPriceChange).toHaveBeenCalledWith(0, 5000);

    Object.defineProperty(window, "innerHeight", { configurable: true, value: origInnerHeight });
    Object.defineProperty(window, "innerWidth", { configurable: true, value: origInnerWidth });
  });

  it("handles mobile popstate without leaving page in SubcategoryModal and TopicModal and avoids calling history.back on select", () => {
    isMobileMock.mockReturnValue(true);
    localStorage.setItem("language", "ru");
    const backSpy = vi.spyOn(window.history, "back").mockImplementation(() => {});

    const onSubOpenChange = vi.fn();
    const onSubSelect = vi.fn();
    const subRender = render(
      <LanguageProvider>
        <SubcategoryModal
          open
          onOpenChange={onSubOpenChange}
          categorySlug="lessons"
          subcategories={sampleCategories[0].subcategories}
          selectedSubcategorySlug=""
          onSelect={onSubSelect}
        />
      </LanguageProvider>,
    );
    window.dispatchEvent(new PopStateEvent("popstate"));
    expect(onSubOpenChange).toHaveBeenCalledWith(false);
    expect(backSpy).not.toHaveBeenCalled();
    subRender.unmount();

    const subSelectRender = render(
      <LanguageProvider>
        <SubcategoryModal
          open
          onOpenChange={vi.fn()}
          categorySlug="lessons"
          subcategories={sampleCategories[0].subcategories}
          selectedSubcategorySlug=""
          onSelect={onSubSelect}
        />
      </LanguageProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: /Индивидуально/i }));
    expect(onSubSelect).toHaveBeenCalledWith("individual");
    expect(backSpy).not.toHaveBeenCalled();
    subSelectRender.unmount();

    const onTopicOpenChange = vi.fn();
    const onTopicSelect = vi.fn();
    const topicRender = render(
      <LanguageProvider>
        <TopicModal
          open
          onOpenChange={onTopicOpenChange}
          categorySlug="lessons"
          topics={sampleCategories[0].topics!}
          selectedTopic=""
          onSelect={onTopicSelect}
        />
      </LanguageProvider>,
    );
    window.dispatchEvent(new PopStateEvent("popstate"));
    expect(onTopicOpenChange).toHaveBeenCalledWith(false);
    expect(backSpy).not.toHaveBeenCalled();
    topicRender.unmount();

    const topicSelectRender = render(
      <LanguageProvider>
        <TopicModal
          open
          onOpenChange={vi.fn()}
          categorySlug="lessons"
          topics={sampleCategories[0].topics!}
          selectedTopic=""
          onSelect={onTopicSelect}
        />
      </LanguageProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: /Английский/i }));
    expect(onTopicSelect).toHaveBeenCalledWith("🇬🇧 Английский");
    expect(backSpy).not.toHaveBeenCalled();
    topicSelectRender.unmount();

    backSpy.mockRestore();
    isMobileMock.mockReturnValue(false);
  });

  it("renders CategoryMenu safely when categories start empty and load later", () => {
    localStorage.setItem("language", "ru");
    const { rerender } = render(
      <LanguageProvider>
        <CategoryMenu
          categories={[]}
          selectedCategorySlug=""
          selectedSubcategorySlug=""
          selectedTopic=""
          onSelect={vi.fn()}
        />
      </LanguageProvider>,
    );
    expect(screen.queryByRole("button", { name: "Ещё" })).toBeNull();
    rerender(
      <LanguageProvider>
        <CategoryMenu
          categories={sampleCategories}
          selectedCategorySlug=""
          selectedSubcategorySlug=""
          selectedTopic=""
          onSelect={vi.fn()}
        />
      </LanguageProvider>,
    );
    expect(screen.getByRole("button", { name: "Ещё" })).toBeInTheDocument();
  });

  it("uses flex-auto on mobile CatalogFilterRow buttons so labels size proportionally", () => {
    isMobileMock.mockReturnValue(true);
    localStorage.setItem("language", "ru");
    render(
      <LanguageProvider>
        <CatalogFilterRow
          categories={sampleCategories}
          categorySlug="lessons"
          subcategorySlug=""
          topic=""
          sort="best"
          minBound={0}
          maxBound={10000}
          hasPriceProducts
          minPrice={null}
          maxPrice={null}
          onSubcategoryChange={vi.fn()}
          onTopicChange={vi.fn()}
          onSortChange={vi.fn()}
          onPriceChange={vi.fn()}
        />
      </LanguageProvider>,
    );
    const subBtn = screen.getByRole("button", { name: "Подкатегории" });
    const topicBtn = screen.getByRole("button", { name: "Темы" });
    expect(subBtn.className).toContain("flex-auto");
    expect(subBtn.className).not.toContain("flex-1");
    expect(topicBtn.className).toContain("flex-auto");
    expect(topicBtn.className).not.toContain("flex-1");
    isMobileMock.mockReturnValue(false);
  });

  it("uses inset focus rings on option buttons inside SubcategoryModal, desktop CategoryMenu, and FormatSelector", () => {
    isMobileMock.mockReturnValue(false);
    localStorage.setItem("language", "ru");

    const subRender = render(
      <LanguageProvider>
        <SubcategoryModal
          open
          onOpenChange={vi.fn()}
          categorySlug="lessons"
          subcategories={sampleCategories[0].subcategories}
          selectedSubcategorySlug=""
          onSelect={vi.fn()}
        />
      </LanguageProvider>,
    );
    const subOption = screen.getByRole("button", { name: /Индивидуально/i });
    expect(subOption.className).toContain("focus-visible:ring-inset");
    expect(subOption.className).not.toContain("focus-ring");
    subRender.unmount();

    const catRender = render(
      <LanguageProvider>
        <CategoryMenu
          categories={sampleCategories}
          selectedCategorySlug="lessons"
          selectedSubcategorySlug=""
          selectedTopic=""
          onSelect={vi.fn()}
        />
      </LanguageProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Ещё" }));
    const catOption = screen.getByRole("option", { name: /Уроки/i });
    const catSubOption = screen.getByRole("option", { name: /Индивидуально/i });
    [catOption, catSubOption].forEach((el) => {
      expect(el.className).toContain("focus-visible:ring-inset");
      expect(el.className).not.toContain("focus-ring");
    });
    catRender.unmount();

    const fmtRender = render(
      <LanguageProvider>
        <FormatSelector value="any" onChange={vi.fn()} />
      </LanguageProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: /Формат:/i }));
    const fmtOption = screen.getByRole("option", { name: /Онлайн/i });
    expect(fmtOption.className).toContain("focus-visible:ring-inset");
    expect(fmtOption.className).not.toContain("focus-ring");
    fmtRender.unmount();
  });

  it("clears stale topic when switching to a subcategory where that topic is absent", () => {
    const programsCat: CatalogCategory = {
      id: "p1",
      slug: "programs",
      name_ru: "Программы",
      name_kk: "Бағдарламалар",
      emoji: "📋",
      sort_order: 1,
      product_count: 2,
      purchase_count: 2,
      subcategories: [
        { id: "w", slug: "workouts", emoji: "🏋️", name_ru: "Тренировки", name_kk: "Жаттығулар", sort_order: 1, product_count: 1 },
        { id: "ed", slug: "education", emoji: "🎓", name_ru: "Обучение", name_kk: "Оқу", sort_order: 2, product_count: 1 },
      ],
      topics: [
        {
          name: "🏋️ Фитнес",
          normalized_name: "фитнес",
          product_count: 1,
          purchase_count: 1,
          newest_at: "2026-12-01T00:00:00Z",
          by_subcategory: {
            workouts: { product_count: 1, purchase_count: 1, newest_at: "2026-12-01T00:00:00Z" },
          },
        },
        {
          name: "🇬🇧 Английский",
          normalized_name: "английский",
          product_count: 1,
          purchase_count: 1,
          newest_at: "2026-12-02T00:00:00Z",
          by_subcategory: {
            workouts: { product_count: 1, purchase_count: 1, newest_at: "2026-12-02T00:00:00Z" },
            education: { product_count: 1, purchase_count: 1, newest_at: "2026-12-02T00:00:00Z" },
          },
        },
      ],
    };

    expect(resolveTopicForSubcategory(programsCat, "workouts", "🏋️ Фитнес")).toBe("🏋️ Фитнес");
    expect(resolveTopicForSubcategory(programsCat, "education", "🏋️ Фитнес")).toBe("");
    expect(resolveTopicForSubcategory(programsCat, "education", "🇬🇧 Английский")).toBe("🇬🇧 Английский");
  });

  it("aligns subcategories and topics to the left and pins filters to the right", async () => {
    localStorage.setItem("language", "ru");
    const renderRow = (category: CatalogCategory) => (
      <LanguageProvider>
        <CatalogFilterRow
          categories={[category]}
          categorySlug={category.slug}
          subcategorySlug=""
          topic=""
          sort="best"
          minBound={0}
          maxBound={10000}
          hasPriceProducts
          minPrice={null}
          maxPrice={null}
          onSubcategoryChange={vi.fn()}
          onTopicChange={vi.fn()}
          onSortChange={vi.fn()}
          onPriceChange={vi.fn()}
        />
      </LanguageProvider>
    );

    const { rerender } = render(renderRow(sampleCategories[0]));
    const left = screen.getByTestId("catalog-filter-left");
    const right = screen.getByTestId("catalog-filter-right");
    expect(left).toHaveClass("flex-1");
    expect(right).toHaveClass("shrink-0");
    expect(left.children).toHaveLength(2);
    expect(left).toHaveTextContent("Подкатегории");
    expect(left).toHaveTextContent("Темы");
    expect(right).toHaveTextContent("Фильтры");

    const topicsOnly: CatalogCategory = {
      ...sampleCategories[0],
      id: "2",
      slug: "courses",
      subcategories: [],
    };
    rerender(renderRow(topicsOnly));
    expect(left.children).toHaveLength(1);
    expect(left.firstElementChild).toHaveTextContent("Темы");
    expect(right).toHaveTextContent("Фильтры");

    const emptyFilters: CatalogCategory = {
      ...sampleCategories[0],
      id: "3",
      slug: "guides",
      subcategories: [],
      topics: [],
    };
    rerender(renderRow(emptyFilters));
    await waitFor(() => {
      expect(left.children).toHaveLength(0);
    });
    expect(right).toHaveTextContent("Фильтры");
  });

  it("left-aligns desktop CategoryMenu headers and shows Reset only in Categories and Subcategories", () => {
    isMobileMock.mockReturnValue(false);
    localStorage.setItem("language", "ru");
    const onSelect = vi.fn();
    render(
      <LanguageProvider>
        <CategoryMenu
          categories={[lessonsWithTopics]}
          selectedCategorySlug="lessons"
          selectedSubcategorySlug="individual"
          selectedTopic="🇰🇿 ЕНТ"
          onSelect={onSelect}
        />
      </LanguageProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Ещё" }));
    const catHeader = screen.getAllByText("Категории").find((el) => el.tagName === "SPAN")!.parentElement!;
    const subHeader = screen.getByText("Подкатегории").parentElement!;
    const topicHeader = screen.getByText("Темы").parentElement!;

    expect(catHeader.className).toContain("text-left");
    expect(subHeader.className).toContain("text-left");
    expect(topicHeader.className).toContain("text-left");

    const resetButtons = screen.getAllByRole("button", { name: "Сбросить" });
    expect(resetButtons).toHaveLength(2);
    expect(catHeader.contains(resetButtons[0])).toBe(true);
    expect(subHeader.contains(resetButtons[1])).toBe(true);
    expect(topicHeader.querySelector("button")).toBeNull();
    expect(resetButtons[0].className).toContain("text-[#FF6B00]");
    expect(resetButtons[0].className).toContain("bg-transparent");

    fireEvent.click(resetButtons[1]);
    expect(onSelect).toHaveBeenLastCalledWith("lessons", "", "");
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    fireEvent.click(resetButtons[0]);
    expect(onSelect).toHaveBeenLastCalledWith("", "", "");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("hides Reset when nothing is selected and keeps selection on re-clicking category or subcategory", () => {
    isMobileMock.mockReturnValue(false);
    localStorage.setItem("language", "ru");
    const onSelect = vi.fn();
    const { rerender } = render(
      <LanguageProvider>
        <CategoryMenu
          categories={[lessonsWithTopics]}
          selectedCategorySlug=""
          selectedSubcategorySlug=""
          selectedTopic=""
          onSelect={onSelect}
        />
      </LanguageProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Ещё" }));
    expect(screen.queryByRole("button", { name: "Сбросить" })).toBeNull();

    rerender(
      <LanguageProvider>
        <CategoryMenu
          categories={[lessonsWithTopics]}
          selectedCategorySlug="lessons"
          selectedSubcategorySlug="individual"
          selectedTopic="🇰🇿 ЕНТ"
          onSelect={onSelect}
        />
      </LanguageProvider>,
    );

    fireEvent.click(screen.getByRole("option", { name: /Уроки/ }));
    expect(onSelect).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("option", { name: /Индивидуально/ }));
    expect(onSelect).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /ЕНТ/ }));
    expect(onSelect).toHaveBeenCalledWith("lessons", "individual", "");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("preserves topic when switching to another subcategory that has it and clears it when absent", () => {
    isMobileMock.mockReturnValue(false);
    localStorage.setItem("language", "ru");
    const mixedCategory: CatalogCategory = {
      ...sampleCategories[0],
      topics: [
        {
          name: "🇬🇧 Английский",
          normalized_name: "английский",
          product_count: 2,
          purchase_count: 5,
          newest_at: "2026-12-01T00:00:00Z",
          by_subcategory: {
            individual: { product_count: 1, purchase_count: 3, newest_at: "2026-12-01T00:00:00Z" },
            group: { product_count: 1, purchase_count: 2, newest_at: "2026-12-01T00:00:00Z" },
          },
        },
        {
          name: "🇰🇿 ЕНТ",
          normalized_name: "ент",
          product_count: 1,
          purchase_count: 2,
          newest_at: "2026-12-02T00:00:00Z",
          by_subcategory: {
            individual: { product_count: 1, purchase_count: 2, newest_at: "2026-12-02T00:00:00Z" },
          },
        },
      ],
    };

    const onSelect = vi.fn();
    const { rerender } = render(
      <LanguageProvider>
        <CategoryMenu
          categories={[mixedCategory]}
          selectedCategorySlug="lessons"
          selectedSubcategorySlug="individual"
          selectedTopic="🇬🇧 Английский"
          onSelect={onSelect}
        />
      </LanguageProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Ещё" }));
    fireEvent.click(screen.getByRole("option", { name: /В группе/ }));
    expect(onSelect).toHaveBeenLastCalledWith("lessons", "group", "🇬🇧 Английский");

    rerender(
      <LanguageProvider>
        <CategoryMenu
          categories={[mixedCategory]}
          selectedCategorySlug="lessons"
          selectedSubcategorySlug="individual"
          selectedTopic="🇰🇿 ЕНТ"
          onSelect={onSelect}
        />
      </LanguageProvider>,
    );

    fireEvent.click(screen.getByRole("option", { name: /В группе/ }));
    expect(onSelect).toHaveBeenLastCalledWith("lessons", "group", "");
  });

  it("renders mobile CategoryMenu as a bottom sheet without back arrow on Categories and advances on re-click", async () => {
    isMobileMock.mockReturnValue(true);
    localStorage.setItem("language", "ru");
    const onSelect = vi.fn();
    render(
      <LanguageProvider>
        <CategoryMenu
          categories={[lessonsWithTopics]}
          selectedCategorySlug="lessons"
          selectedSubcategorySlug="individual"
          selectedTopic="🇰🇿 ЕНТ"
          onSelect={onSelect}
        />
      </LanguageProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Ещё" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog.className).toContain("h-[82dvh]");
    expect(dialog.className).toContain("rounded-t-2xl");
    expect(dialog.parentElement?.querySelector(".bg-black\\/50")).not.toBeNull();
    expect(dialog.querySelector(".bg-\\[\\#D1D5DB\\]")).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Назад" })).toBeNull();
    expect(screen.getByRole("button", { name: "Сбросить" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Уроки/ }));
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Назад" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Сбросить" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Индивидуально/ }));
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Назад" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Сбросить" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /ЕНТ/ }));
    await waitFor(() => expect(onSelect).toHaveBeenCalledWith("lessons", "individual", ""));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    isMobileMock.mockReturnValue(false);
  });
});
