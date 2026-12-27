import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LanguageProvider } from "@/contexts/LanguageContext";
import FormatSelector from "@/components/marketplace/FormatSelector";
import CatalogFilterRow from "@/components/marketplace/CatalogFilterRow";
import CatalogFiltersPanel, { countActiveCatalogFilters } from "@/components/marketplace/CatalogFiltersPanel";
import TopicModal from "@/components/marketplace/TopicModal";
import CategoryMenu from "@/components/marketplace/CategoryMenu";
import type { CatalogCategory } from "@/lib/catalog";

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

  it("moves selected subcategory first and shows dropdown only when more than 2 subcategories", () => {
    isMobileMock.mockReturnValue(false);
    localStorage.setItem("language", "ru");
    const onSubcategoryChange = vi.fn();
    const materialsCat: CatalogCategory = {
      id: "m1",
      slug: "materials",
      name_ru: "Материалы",
      name_kk: "Материалдар",
      emoji: "📁",
      sort_order: 1,
      product_count: 5,
      purchase_count: 10,
      subcategories: [
        { id: "v", slug: "video-courses", emoji: "🎥", name_ru: "Видеокурсы", name_kk: "Бейнекурстар", sort_order: 1, product_count: 2 },
        { id: "e", slug: "ebooks", emoji: "📚", name_ru: "Электронные книги", name_kk: "Электронды кітаптар", sort_order: 2, product_count: 2 },
        { id: "f", slug: "files", emoji: "📁", name_ru: "Файлы", name_kk: "Файлдар", sort_order: 3, product_count: 1 },
      ],
      topics: [],
    };
    const { rerender } = render(
      <LanguageProvider>
        <CatalogFilterRow
          categories={[materialsCat]}
          categorySlug="materials"
          subcategorySlug="video-courses"
          topic=""
          sort="best"
          minBound={0}
          maxBound={10000}
          hasPriceProducts
          minPrice={null}
          maxPrice={null}
          onSubcategoryChange={onSubcategoryChange}
          onTopicChange={vi.fn()}
          onSortChange={vi.fn()}
          onPriceChange={vi.fn()}
        />
      </LanguageProvider>,
    );

    const group = screen.getByRole("group");
    expect(Array.from(group.querySelectorAll("button")).map((el) => el.textContent)).toEqual([
      "🎥Видеокурсы",
      "📚Электронные книги",
      "📁Файлы",
    ]);

    const subHeaderBtn = screen.getByRole("button", { name: "Подкатегории" });
    expect(subHeaderBtn).toBeInTheDocument();
    fireEvent.click(subHeaderBtn);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Электронные книги/i, hidden: false }));

    rerender(
      <LanguageProvider>
        <CatalogFilterRow
          categories={[materialsCat]}
          categorySlug="materials"
          subcategorySlug="ebooks"
          topic=""
          sort="best"
          minBound={0}
          maxBound={10000}
          hasPriceProducts
          minPrice={null}
          maxPrice={null}
          onSubcategoryChange={onSubcategoryChange}
          onTopicChange={vi.fn()}
          onSortChange={vi.fn()}
          onPriceChange={vi.fn()}
        />
      </LanguageProvider>,
    );

    expect(Array.from(group.querySelectorAll("button")).map((el) => el.textContent)).toEqual([
      "📚Электронные книги",
      "🎥Видеокурсы",
      "📁Файлы",
    ]);

    rerender(
      <LanguageProvider>
        <CatalogFilterRow
          categories={[sampleCategories[0]]}
          categorySlug="lessons"
          subcategorySlug="group"
          topic=""
          sort="best"
          minBound={0}
          maxBound={10000}
          hasPriceProducts
          minPrice={null}
          maxPrice={null}
          onSubcategoryChange={onSubcategoryChange}
          onTopicChange={vi.fn()}
          onSortChange={vi.fn()}
          onPriceChange={vi.fn()}
        />
      </LanguageProvider>,
    );

    const twoSubsGroup = screen.getAllByRole("group")[0];
    expect(Array.from(twoSubsGroup.querySelectorAll("button")).map((el) => el.textContent)).toEqual([
      "👥В группе",
      "👤Индивидуально",
    ]);
    expect(screen.queryByRole("button", { name: "Подкатегории" })).toBeNull();
    const subStaticLabel = screen.getByText("Подкатегории").parentElement;
    expect(subStaticLabel?.querySelector("svg")).not.toBeNull();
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
});
