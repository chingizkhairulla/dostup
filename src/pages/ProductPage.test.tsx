import { fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import type { Product } from "@/hooks/useProducts";

const product = {
  id: "product-1",
  creator_id: "creator-1",
  title: "SAT Preparation",
  headline: "Интенсив",
  description: "Описание курса",
  price: 49000,
  image_url: null,
  video_url: null,
  media: [],
  has_schedule: false,
  is_active: true,
  slug: "sat-prep",
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
  kaspi_link: "https://kaspi.kz/pay/x",
  kaspi_phone: null,
  telegram_link: null,
  faq: [],
  access_duration_days: null,
  is_paused: false,
  paused_message: null,
  author_name: "SAT Academy",
  seller_handle: "sat-academy",
  seller_avatar_url: null,
  category_slug: "online-lessons",
  payment_type: "one_time",
  recurring_interval: null,
  has_free_trial: false,
  trial_days: null,
  pricing_options: [],
} as unknown as Product;

// Signed in: this is exactly the state in which the old preview leaked the
// platform navigation, so the header must be the real one, not a stub.
vi.mock("@/contexts/SimpleAuthContext", () => ({
  useSimpleAuth: () => ({
    user: { id: "user-1" },
    profileType: "creator",
    profiles: [],
    switchProfile: vi.fn(),
    status: "authenticated",
    sessionToken: "session-token",
  }),
}));

let loadedProduct = product;
vi.mock("@/hooks/useProducts", () => ({
  useProduct: (id?: string) => ({ data: id ? loadedProduct : null, isLoading: false }),
  useProductProgram: () => ({ data: [] }),
}));

const invokeApi = vi.fn(async (...args: unknown[]) =>
  args[0] === "manage-reviews" ? { reviews: [], avgRating: 0, reviewCount: 0 } : {},
);
vi.mock("@/lib/sessionApi", () => ({
  invokeApi: (...args: unknown[]) => invokeApi(...args),
  creatorCreds: () => ({}),
}));

import ProductPage from "@/pages/ProductPage";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { InstallPromptProvider } from "@/contexts/InstallPromptContext";

// Mounted on real routes so `useParams` behaves as it does in the app.
function renderPage(ui: ReactNode, route = "/p/sat-prep") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <LanguageProvider>
        <InstallPromptProvider>
          <MemoryRouter initialEntries={[route]}>
            <Routes>
              <Route path="/p/:productId" element={ui} />
            </Routes>
          </MemoryRouter>
        </InstallPromptProvider>
      </LanguageProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  loadedProduct = product;
  invokeApi.mockClear();
});

describe("ProductPage chrome", () => {
  it("renders the global header with the platform navigation", () => {
    const { container } = renderPage(<ProductPage />, "/p/sat-prep");

    const header = container.querySelector("header");
    expect(header).not.toBeNull();
    expect(within(header as HTMLElement).getAllByRole("button").length).toBeGreaterThan(0);
  });

  // Round 3: the back control rides in the sticky header bar, so it stays in
  // view while the page scrolls, and it is a history-aware button, not a link.
  it("puts the back control in the sticky header bar", () => {
    renderPage(<ProductPage />, "/p/sat-prep");

    const back = screen.getByRole("button", { name: "Назад" });
    expect(screen.getByTestId("header-below")).toContainElement(back);
    expect(screen.queryByRole("link", { name: "Назад" })).not.toBeInTheDocument();
  });

  it("renders the back control and the seller storefront link", () => {
    renderPage(<ProductPage />, "/p/sat-prep");

    expect(screen.getByText("Назад")).toBeInTheDocument();
    const sellerLink = screen.getAllByRole("link").find(
      (link) => link.getAttribute("href") === "/s/sat-academy",
    );
    expect(sellerLink).toBeDefined();
  });
});

// Regression: the title shared one flex row with the Share/Report buttons and
// was `flex-1` (basis 0), so flex-wrap never wrapped it. On a phone it was
// squeezed to ~55px and `break-words` chopped "Программирование" into a column
// of syllables. The title must own its row, with the actions underneath.
describe("ProductPage title layout", () => {
  const withTitle = (title: string) => ({ ...product, title }) as Product;

  function titleAndActions(title: string) {
    loadedProduct = withTitle(title);
    const { container } = renderPage(<ProductPage />);
    const heading = container.querySelector("h1") as HTMLElement;
    return { heading, container };
  }

  it("does not put the title in a flex row alongside the actions", () => {
    const { heading } = titleAndActions("Программирование");
    const parent = heading.parentElement as HTMLElement;

    expect(parent.className).not.toMatch(/\bflex\b/);
    expect(heading.className).not.toMatch(/\bflex-1\b/);
  });

  it("keeps a short title at the full display size", () => {
    const { heading } = titleAndActions("Программирование");
    expect(heading).toHaveClass("public-display");
  });

  it("steps a long title down so it does not stack into huge lines", () => {
    const { heading } = titleAndActions("Основы веб-разработки для новичков");
    expect(heading).toHaveClass("public-display-long");
    expect(heading).not.toHaveClass("public-display");
  });

  it("steps a very long title down further", () => {
    const { heading } = titleAndActions(
      "Подготовка к SAT для поступления в американские университеты с нуля",
    );
    expect(heading).toHaveClass("public-display-xlong");
  });

  it("still breaks a single unbreakable word instead of overflowing", () => {
    const { heading } = titleAndActions("Электроэнцефалографическаядиагностика");
    expect(heading.className).toMatch(/break-words/);
  });
});

// Regression found in a real browser: below `lg` the page grid had no column
// template, so its single track was `auto` and grew to the width of the longest
// unbreakable word in the title (overflow-wrap does not shrink min-content).
// The whole column, cover image included, then ran off the right edge of the
// phone. The track has to be allowed to shrink to the viewport.
describe("ProductPage column can shrink to the viewport", () => {
  it("uses a shrinkable single column below the desktop breakpoint", () => {
    loadedProduct = { ...product, title: "Электроэнцефалографическаядиагностика" } as Product;
    const { container } = renderPage(<ProductPage />);
    const grid = (container.querySelector("h1") as HTMLElement).closest(".grid") as HTMLElement;

    expect(grid).not.toBeNull();
    expect(grid.className).toMatch(/(^|\s)grid-cols-1(\s|$)/);
  });
});

// ---- Round 3: customer feedback on the product page -----------------------------------
describe("the purchase card", () => {
  const subscription = {
    ...product,
    payment_type: "recurring",
    recurring_interval: "1m",
    category_slug: "subscriptions",
    access_duration_days: 30,
  } as unknown as Product;

  const card = (container: HTMLElement) =>
    container.querySelector("[data-testid='purchase-aside']") as HTMLElement;

  it("puts the seller in the sticky heading and shows the payment period in the card", () => {
    const { container } = renderPage(<ProductPage />, "/p/product-1");
    expect(screen.getByTestId("header-below")).toHaveTextContent("SAT Academy");
    expect(card(container)).not.toHaveTextContent("SAT Academy");
    expect(card(container)).toHaveTextContent("Разово");
  });

  // The card sat inside an aside exactly as tall as the card (items-start), so
  // `sticky` had no room to move. The aside itself now sticks, within the grid.
  it("stays in place while scrolling: the aside is sticky, not the card inside it", () => {
    const { container } = renderPage(<ProductPage />, "/p/product-1");
    const aside = card(container);

    expect(aside.className).toMatch(/(^|\s)lg:sticky(\s|$)/);
    expect(aside.className).toMatch(/lg:top-\[var\(--public-sticky-offset/);
    expect(aside.querySelector(".sticky")).toBeNull();
  });
});

describe("the product's free trial", () => {
  it("takes the place of the buy button", () => {
    loadedProduct = { ...product, has_free_trial: true, trial_mode: "period", trial_days: 7 } as unknown as Product;
    renderPage(<ProductPage />, "/p/product-1");

    expect(screen.getAllByRole("button", { name: "Получить пробный доступ" })).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Купить" })).toBeNull();
  });
});

describe("product actions", () => {
  it("shares from the page and opens reporting via more actions", () => {
    renderPage(<ProductPage />, "/p/product-1");

    expect(screen.getByRole("button", { name: "Поделиться" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Пожаловаться" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Другие действия" }));
    fireEvent.click(screen.getByRole("button", { name: "Пожаловаться" }));
    expect(screen.getByRole("dialog", { name: "Пожаловаться" })).toBeInTheDocument();
  });
});
