import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { LanguageProvider } from "@/contexts/LanguageContext";
import CreatorUsersTab from "./CreatorUsersTab";
import BuyerDetailsDialog, { type BuyerPurchase } from "./BuyerDetailsDialog";
import CreatorMessagesTab from "./CreatorMessagesTab";

const invokeApiMock = vi.hoisted(() => vi.fn());
const fetchReceiptBlobMock = vi.hoisted(() => vi.fn());
const contactsState = vi.hoisted(() => ({
  items: [] as Array<{
    peer_id: string;
    name: string;
    avatar_url: string | null;
    product_ids: string[];
    active: boolean;
    origin_product_id?: string | null;
    last_message_at: string | null;
    last_message_preview: string | null;
    unread: number;
  }>,
}));

vi.mock("@/lib/sessionApi", () => ({
  invokeApi: invokeApiMock,
  creatorCreds: () => ({ token: "tok", creatorName: "seller" }),
  studentCreds: () => ({ sessionToken: "tok" }),
  fetchCreatorReceiptBlob: fetchReceiptBlobMock,
}));

vi.mock("@/hooks/useProducts", () => ({
  useCreatorProducts: () => ({
    data: [{ id: "p-1", title: "Английский курс", trial_mode: null }],
    isLoading: false,
  }),
}));

vi.mock("@/hooks/useSelectedCreatorProduct", () => ({
  useSelectedCreatorProduct: () => ["p-1", vi.fn()],
}));

vi.mock("./CreatorApplications", () => ({
  useApplications: () => ({ data: [] }),
  PendingApplicationCards: () => null,
  WaitlistSection: () => null,
}));

vi.mock("@/hooks/useAnnouncements", () => ({
  useAnnouncements: () => ({ data: [], isLoading: false }),
  useAnnouncementsForProducts: () => ({ data: [] }),
  useCreateAnnouncement: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUpdateAnnouncement: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDeleteAnnouncement: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

vi.mock("@/components/messages/DirectChat", () => ({
  useDirectContacts: () => ({ data: contactsState.items, isLoading: false }),
  default: ({ peerId }: { peerId: string }) => <div data-testid="open-direct-chat">{peerId}</div>,
}));

vi.mock("@/components/announcements/AnnouncementFeed", () => ({
  default: () => <div data-testid="channel-feed" />,
}));

vi.mock("./AnnouncementComposer", () => ({
  default: () => <div data-testid="announcement-composer" />,
}));

const DELETED_PURCHASE: BuyerPurchase = {
  id: "sp-del",
  product_id: "p-1",
  status: "revoked",
  amount: 10000,
  created_at: "2026-12-10T10:00:00.000Z",
  assigned_teacher_id: null,
  can_choose_teacher: false,
  buyer_deleted: true,
  buyer_deleted_at: "2026-12-20T10:00:00.000Z",
  simple_user: {
    id: "",
    name: "Асель Жакупова",
    first_name: "Асель",
    last_name: "Жакупова",
    phone: "",
    nickname: "asel_k",
  },
  product: { title: "Английский курс" },
  receipts: [
    { id: "r-last", verification_status: "confirmed", detected_amount: 10000, receipt_mime_type: "image/jpeg", created_at: "2026-12-12T10:00:00.000Z" },
    { id: "r-older", verification_status: "confirmed", detected_amount: 10000, receipt_mime_type: "image/jpeg", created_at: "2026-12-01T10:00:00.000Z" },
  ],
};

const LIVE_ACTIVE_PURCHASE = {
  id: "sp-active",
  product_id: "p-1",
  status: "completed",
  amount: 12000,
  created_at: "2026-12-15T10:00:00.000Z",
  assigned_teacher_id: null,
  can_choose_teacher: false,
  buyer_deleted: false,
  user: { id: "b-active", name: "Иван Петров", phone: "", nickname: "ivan_p" },
  receipts: [],
  subscription: null,
};

const LIVE_REVOKED_PURCHASE = {
  id: "sp-revoked",
  product_id: "p-1",
  status: "revoked",
  amount: 8000,
  created_at: "2026-12-12T10:00:00.000Z",
  assigned_teacher_id: null,
  can_choose_teacher: false,
  buyer_deleted: false,
  user: { id: "b-revoked", name: "Мария Соколова", phone: "", nickname: "maria_s" },
  receipts: [],
  subscription: null,
};

function renderWithProviders(ui: React.ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <LanguageProvider>{ui}</LanguageProvider>
    </QueryClientProvider>,
  );
}

describe("Deleted buyer on seller side", () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("language", "ru");
    invokeApiMock.mockReset();
    fetchReceiptBlobMock.mockReset();
    contactsState.items = [];
    Object.defineProperty(URL, "createObjectURL", { value: vi.fn(() => "blob:receipt"), configurable: true });
    Object.defineProperty(URL, "revokeObjectURL", { value: vi.fn(), configurable: true });
  });

  it("shows deleted buyer in Inactive with gray badge, supports name and @nickname search, and keeps normal buyers intact", async () => {
    invokeApiMock.mockImplementation(async (_fn: string, body: Record<string, unknown>) => {
      if (body.action === "list") return { products: [{ id: "p-1", title: "Английский курс" }] };
      if (body.action === "list_purchases") {
        return {
          purchases: [
            {
              ...DELETED_PURCHASE,
              user: DELETED_PURCHASE.simple_user,
            },
            LIVE_ACTIVE_PURCHASE,
            LIVE_REVOKED_PURCHASE,
          ],
        };
      }
      if (body.action === "list_creator_teachers") return { teachers: [] };
      return {};
    });

    renderWithProviders(<CreatorUsersTab creatorName="seller" />);

    const deletedLabel = await screen.findByText("Профиль удалён");
    expect(deletedLabel.className).toContain("text-muted-foreground");
    expect(deletedLabel.className).not.toContain("text-destructive");

    const closedLabel = screen.getByText("Доступ закрыт");
    expect(closedLabel.className).toContain("text-destructive");

    expect(screen.getByText("Иван П.")).toBeInTheDocument();
    expect(screen.getByText("Асель Ж.")).toBeInTheDocument();
    expect(screen.getByText("Мария С.")).toBeInTheDocument();

    const search = screen.getByPlaceholderText("Поиск покупателей...");
    fireEvent.change(search, { target: { value: "@asel_k" } });
    expect(screen.getByText("Асель Ж.")).toBeInTheDocument();
    expect(screen.queryByText("Иван П.")).toBeNull();
    expect(screen.queryByText("Мария С.")).toBeNull();

    fireEvent.change(search, { target: { value: "Жакупова" } });
    expect(screen.getByText("Асель Ж.")).toBeInTheDocument();
  });

  it("shows only name, nickname, product, gray label, and latest receipt in BuyerDetailsDialog for deleted buyer", async () => {
    fetchReceiptBlobMock.mockResolvedValue(new Blob(["receipt"], { type: "image/jpeg" }));

    const { unmount } = renderWithProviders(
      <BuyerDetailsDialog
        purchase={DELETED_PURCHASE}
        onOpenChange={vi.fn()}
        onSetAccess={vi.fn()}
        teachers={[{ id: "t-1", name: "Учитель" }]}
        teacherValue="author"
        onTeacherChange={vi.fn()}
      />,
    );

    expect(screen.getByText("Асель Жакупова")).toBeInTheDocument();
    expect(screen.getByText("@asel_k")).toBeInTheDocument();
    expect(screen.getByText("Английский курс")).toBeInTheDocument();
    const label = screen.getByText("Профиль удалён");
    expect(label.className).toContain("text-muted-foreground");
    expect(screen.queryByRole("button", { name: "Открыть доступ" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Закрыть доступ" })).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();

    const receiptsToggle = screen.getByRole("button", { name: /Чеки/i });
    expect(receiptsToggle).toHaveTextContent("1");
    fireEvent.click(receiptsToggle);
    fireEvent.click(screen.getByText(/12 декабря 2026/));

    await waitFor(() => {
      expect(fetchReceiptBlobMock).toHaveBeenCalledWith("r-last");
      expect(screen.getByRole("button", { name: "Скачать" })).toBeInTheDocument();
    });
    unmount();

    renderWithProviders(
      <BuyerDetailsDialog
        purchase={{
          ...DELETED_PURCHASE,
          id: "sp-revoked",
          buyer_deleted: false,
          buyer_deleted_at: null,
          simple_user: { id: "b-revoked", name: "Мария Соколова", phone: "", nickname: "maria_s" },
        }}
        onOpenChange={vi.fn()}
        onSetAccess={vi.fn()}
        teachers={[{ id: "t-1", name: "Учитель" }]}
        teacherValue="author"
        onTeacherChange={vi.fn()}
      />,
    );

    expect(screen.getByText("Доступ закрыт")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Открыть доступ" })).toBeInTheDocument();
    expect(screen.getByRole("combobox")).toBeInTheDocument();
  });

  it("drops deleted buyer chat when contacts update in CreatorMessagesTab", async () => {
    contactsState.items = [
      {
        peer_id: "buyer-1",
        name: "Асель",
        avatar_url: null,
        product_ids: ["p-1"],
        active: true,
        last_message_at: "2026-12-20T10:00:00Z",
        last_message_preview: "Привет",
        unread: 0,
      },
    ];

    const { rerender } = renderWithProviders(<CreatorMessagesTab />);
    fireEvent.click(screen.getByRole("tab", { name: /Личные чаты/i }));
    fireEvent.click(await screen.findByText("Асель"));
    expect(await screen.findByTestId("open-direct-chat")).toHaveTextContent("buyer-1");

    contactsState.items = [];
    rerender(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <LanguageProvider>
          <CreatorMessagesTab />
        </LanguageProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.queryByTestId("open-direct-chat")).toBeNull();
      expect(screen.getByTestId("channel-feed")).toBeInTheDocument();
    });
  });

  it("renders deleted buyer badge in Kazakh and English", () => {
    localStorage.setItem("language", "kk");
    const kkRender = renderWithProviders(
      <BuyerDetailsDialog
        purchase={DELETED_PURCHASE}
        onOpenChange={vi.fn()}
        onSetAccess={vi.fn()}
        teachers={[]}
        teacherValue="author"
        onTeacherChange={vi.fn()}
      />,
    );
    expect(screen.getByText("Профиль жойылған")).toBeInTheDocument();
    kkRender.unmount();

    localStorage.setItem("language", "en");
    renderWithProviders(
      <BuyerDetailsDialog
        purchase={DELETED_PURCHASE}
        onOpenChange={vi.fn()}
        onSetAccess={vi.fn()}
        teachers={[]}
        teacherValue="author"
        onTeacherChange={vi.fn()}
      />,
    );
    expect(screen.getByText("Profile deleted")).toBeInTheDocument();
  });
});
