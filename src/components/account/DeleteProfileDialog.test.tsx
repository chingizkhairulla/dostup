import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { LanguageProvider } from "@/contexts/LanguageContext";
import DeleteProfileDialog, { type BuyerDeletePurchase } from "@/components/account/DeleteProfileDialog";
import AccountSettingsView from "@/components/account/AccountSettingsView";

const invokeApiMock = vi.hoisted(() => vi.fn());
const navigateMock = vi.hoisted(() => vi.fn());
const logoutMock = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
const removeProfileMock = vi.hoisted(() => vi.fn());
const authState = vi.hoisted(() => ({
  profileType: "buyer" as "buyer" | "creator" | "school" | null,
  profiles: [{ id: "buyer-1", type: "buyer", displayName: "Али", createdAt: "2026-12-01T00:00:00Z" }] as Array<{
    id: string;
    type: string;
    displayName: string;
    createdAt: string;
  }>,
}));

vi.mock("@/lib/sessionApi", () => ({
  invokeApi: invokeApiMock,
  creatorCreds: () => ({ token: "tok-1", creatorName: "seller" }),
}));

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return { ...actual, useNavigate: () => navigateMock };
});

vi.mock("@/contexts/SimpleAuthContext", () => ({
  useSimpleAuth: () => ({
    logout: logoutMock,
    profileType: authState.profileType,
    profiles: authState.profiles,
    switchProfile: vi.fn(),
    setProfileName: vi.fn(),
    applySession: vi.fn(),
    removeProfile: removeProfileMock,
    nickname: "ali_buyer",
    setNickname: vi.fn(),
  }),
}));

vi.mock("@/hooks/usePWADetection", () => ({ usePWADetection: () => false }));
vi.mock("@/lib/firebase", () => ({ unregisterPushToken: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/components/account/AvatarSettings", () => ({ default: () => null }));
vi.mock("@/components/account/NicknameSettings", () => ({ default: () => null }));
vi.mock("@/components/account/BioSettingsCard", () => ({ default: () => null }));
vi.mock("@/components/account/BuyerNameSettings", () => ({ default: () => null }));
vi.mock("@/components/LanguageSwitcher", () => ({ default: () => null }));
vi.mock("@/components/account/TimezoneSelector", () => ({ default: () => null }));
vi.mock("@/components/NotificationPreferences", () => ({ default: () => null }));

function renderDialog(props: {
  onConfirmDelete?: () => Promise<boolean>;
  deleting?: boolean;
  profileType?: "buyer" | "seller";
  profileId?: string;
} = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const onConfirmDelete = props.onConfirmDelete ?? vi.fn().mockResolvedValue(true);
  const onClose = vi.fn();
  const result = render(
    <QueryClientProvider client={queryClient}>
      <LanguageProvider>
        <DeleteProfileDialog
          open
          profileId={props.profileId ?? (props.profileType === "buyer" ? "buyer-1" : "seller-1")}
          profileType={props.profileType ?? "seller"}
          deleting={props.deleting ?? false}
          onClose={onClose}
          onConfirmDelete={onConfirmDelete}
        />
      </LanguageProvider>
    </QueryClientProvider>,
  );
  return { ...result, onConfirmDelete, onClose, queryClient };
}

describe("DeleteProfileDialog", () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("language", "ru");
    localStorage.setItem("creator_token", "tok-1");
    invokeApiMock.mockReset();
  });

  it("blocks deletion when active buyers exist and toggles sales closed", async () => {
    invokeApiMock.mockImplementation(async (_fn: string, body: Record<string, unknown>) => {
      if (body.action === "delete_profile_status") {
        return { activeBuyers: 2, salesClosed: false };
      }
      if (body.action === "set_profile_sales_closed") {
        return { ok: true, salesClosed: body.closed };
      }
      return {};
    });

    renderDialog();

    expect(
      await screen.findByText("Удалить профиль нельзя, пока есть активные покупатели"),
    ).toBeInTheDocument();
    expect(screen.getByText("Завершить продажи", { selector: "span" })).toBeInTheDocument();
    expect(
      screen.getByText(
        "Никто не сможет приобрести или снова оплатить ваши продукты. После чего активных покупателей не останется и вы сможете удалить профиль",
      ),
    ).toBeInTheDocument();

    const toggle = screen.getByRole("switch");
    fireEvent.click(toggle);

    await waitFor(() => {
      expect(invokeApiMock).toHaveBeenCalledWith("manage-profile", {
        action: "set_profile_sales_closed",
        token: "tok-1",
        profileId: "seller-1",
        closed: true,
      });
    });
  });

  it("shows minimal confirmation with only the yes button and no close cross when no active buyers remain", async () => {
    invokeApiMock.mockResolvedValue({ activeBuyers: 0, salesClosed: true });
    const { onConfirmDelete } = renderDialog();

    expect(await screen.findByRole("heading", { name: "Точно удалить?" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Закрыть" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Нет" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Да" }));

    await waitFor(() => {
      expect(onConfirmDelete).toHaveBeenCalledTimes(1);
    });
  });

  it("renders blocked state in Kazakh and English", async () => {
    invokeApiMock.mockResolvedValue({ activeBuyers: 1, salesClosed: false });

    localStorage.setItem("language", "kk");
    const { unmount } = render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <LanguageProvider>
          <DeleteProfileDialog
            open
            profileId="seller-1"
            deleting={false}
            onClose={vi.fn()}
            onConfirmDelete={vi.fn().mockResolvedValue(true)}
          />
        </LanguageProvider>
      </QueryClientProvider>,
    );
    expect(
      await screen.findByText("Белсенді сатып алушылар бар кезде профильді жою мүмкін емес"),
    ).toBeInTheDocument();
    unmount();

    localStorage.setItem("language", "en");
    renderDialog();
    expect(
      await screen.findByText("You can't delete the profile while it has active buyers"),
    ).toBeInTheDocument();
  });

  it("falls back to manage-products when deployed manage-profile returns invalid_handle", async () => {
    invokeApiMock.mockImplementation(async (fn: string, body: Record<string, unknown>) => {
      if (fn === "manage-profile") {
        throw new Error("invalid_handle");
      }
      if (fn === "manage-products" && body.action === "list") {
        return { products: [{ id: "p-1" }, { id: "p-2" }] };
      }
      if (fn === "manage-products" && body.action === "delete_status") {
        return { activeBuyers: 1, salesClosed: false };
      }
      if (fn === "manage-products" && body.action === "set_sales_closed") {
        return { ok: true, salesClosed: body.closed };
      }
      return {};
    });

    renderDialog();

    expect(
      await screen.findByText("Удалить профиль нельзя, пока есть активные покупатели"),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("switch"));

    await waitFor(() => {
      expect(invokeApiMock).toHaveBeenCalledWith("manage-products", {
        action: "set_sales_closed",
        token: "tok-1",
        creatorName: "seller",
        id: "p-1",
        closed: true,
      });
      expect(invokeApiMock).toHaveBeenCalledWith("manage-products", {
        action: "set_sales_closed",
        token: "tok-1",
        creatorName: "seller",
        id: "p-2",
        closed: true,
      });
    });
  });

  it("stops Escape from bubbling to window and keeps mobile side margins", async () => {
    invokeApiMock.mockResolvedValue({ activeBuyers: 0, salesClosed: true });
    const windowKeyHandler = vi.fn();
    window.addEventListener("keydown", windowKeyHandler);

    const first = renderDialog({ deleting: false });
    expect(await screen.findByRole("heading", { name: "Точно удалить?" })).toBeInTheDocument();
    expect(screen.getByRole("dialog").className).toContain("w-[calc(100vw-2rem)]");

    fireEvent.keyDown(document, { key: "Escape" });
    expect(windowKeyHandler).not.toHaveBeenCalled();
    expect(first.onClose).toHaveBeenCalledTimes(1);
    first.unmount();

    const second = renderDialog({ deleting: true });
    expect(await screen.findByRole("heading", { name: "Точно удалить?" })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(windowKeyHandler).not.toHaveBeenCalled();
    expect(second.onClose).not.toHaveBeenCalled();
    second.unmount();

    window.removeEventListener("keydown", windowKeyHandler);
  });
});

const ALL_ACCESS_PURCHASES: BuyerDeletePurchase[] = [
  { id: "p-1", title: "Очень длинное название курса которое должно обрезаться", access: "forever", date: null },
  { id: "p-2", title: "Курс со сроком", access: "until", date: "2027-01-15T12:00:00.000Z" },
  { id: "p-3", title: "Абонемент в зал", access: "paid_until", date: "2027-01-15T12:00:00.000Z" },
  { id: "p-4", title: "Бесплатный гайд", access: "free", date: null },
  { id: "p-5", title: "Пробный урок", access: "trial", date: "2027-01-15T12:00:00.000Z" },
];

describe("DeleteProfileDialog buyer flow", () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("language", "ru");
    localStorage.setItem("creator_token", "tok-1");
    localStorage.setItem("profile_id", "buyer-1");
    invokeApiMock.mockReset();
    navigateMock.mockReset();
    logoutMock.mockClear();
    removeProfileMock.mockClear();
    authState.profileType = "buyer";
    authState.profiles = [{ id: "buyer-1", type: "buyer", displayName: "Али", createdAt: "2026-12-01T00:00:00Z" }];
  });

  it("opens confirmation directly when buyer has no active purchases", async () => {
    invokeApiMock.mockResolvedValue({ purchases: [] });
    const { onConfirmDelete } = renderDialog({ profileType: "buyer" });

    expect(await screen.findByRole("heading", { name: "Точно удалить?" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Вы потеряете доступ к покупкам:" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Да" }));

    await waitFor(() => {
      expect(onConfirmDelete).toHaveBeenCalledTimes(1);
    });
  });

  it("renders all 5 access types with scroll class, truncation, and refund note", async () => {
    invokeApiMock.mockResolvedValue({ purchases: ALL_ACCESS_PURCHASES });
    const { unmount } = renderDialog({ profileType: "buyer" });

    expect(await screen.findByRole("heading", { name: "Вы потеряете доступ к покупкам:" })).toBeInTheDocument();
    const firstTitle = screen.getByText("Очень длинное название курса которое должно обрезаться");
    expect(firstTitle.className).toContain("truncate");
    expect(firstTitle.closest(".editor-scroll")).not.toBeNull();
    expect(screen.getByText("Доступ навсегда")).toBeInTheDocument();
    expect(screen.getByText("Доступ до 15 января")).toBeInTheDocument();
    expect(screen.getByText("Оплачено до 15 января")).toBeInTheDocument();
    expect(screen.getByText("Бесплатно")).toBeInTheDocument();
    expect(screen.getByText("Пробный доступ")).toBeInTheDocument();
    expect(screen.getByText("Деньги автоматически не вернутся")).toBeInTheDocument();
    const understand = screen.getByRole("button", { name: "Я понимаю" });
    expect(understand.className).toContain("bg-[#FF6B00]");
    unmount();

    localStorage.setItem("language", "kk");
    const kkRender = renderDialog({ profileType: "buyer" });
    expect(await screen.findByRole("heading", { name: "Сатып алуларға қолжетімділікті жоғалтасыз:" })).toBeInTheDocument();
    expect(screen.getByText("Мәңгілік қолжетімділік")).toBeInTheDocument();
    expect(screen.getByText("Тегін")).toBeInTheDocument();
    expect(screen.getByText("Сынақ қолжетімділігі")).toBeInTheDocument();
    expect(screen.getByText("15 қаңтар дейін қолжетімді")).toBeInTheDocument();
    expect(screen.getByText("15 қаңтар дейін төленген")).toBeInTheDocument();
    expect(screen.getByText("Ақша автоматты түрде қайтарылмайды")).toBeInTheDocument();
    kkRender.unmount();

    localStorage.setItem("language", "en");
    renderDialog({ profileType: "buyer" });
    expect(await screen.findByRole("heading", { name: "You will lose access to your purchases:" })).toBeInTheDocument();
    expect(screen.getByText("Lifetime access")).toBeInTheDocument();
    expect(screen.getByText("Access until 15 January")).toBeInTheDocument();
    expect(screen.getByText("Paid until 15 January")).toBeInTheDocument();
    expect(screen.getByText("Free")).toBeInTheDocument();
    expect(screen.getByText("Trial access")).toBeInTheDocument();
    expect(screen.getByText("No automatic refund")).toBeInTheDocument();
  });

  it("hides the refund note when all purchases are only free or trial", async () => {
    invokeApiMock.mockResolvedValue({
      purchases: [
        { id: "p-free", title: "Бесплатный гайд", access: "free", date: null },
        { id: "p-trial", title: "Пробный урок", access: "trial", date: "2027-01-15T12:00:00.000Z" },
      ],
    });
    renderDialog({ profileType: "buyer" });

    expect(await screen.findByRole("heading", { name: "Вы потеряете доступ к покупкам:" })).toBeInTheDocument();
    expect(screen.queryByText("Деньги автоматически не вернутся")).toBeNull();
  });

  it("stacks confirmation over warning and closes one modal at a time via click, Escape, and popstate", async () => {
    invokeApiMock.mockResolvedValue({ purchases: [ALL_ACCESS_PURCHASES[0]] });
    const windowKeyHandler = vi.fn();
    window.addEventListener("keydown", windowKeyHandler);
    const { onClose } = renderDialog({ profileType: "buyer" });

    expect(await screen.findByRole("heading", { name: "Вы потеряете доступ к покупкам:" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Я понимаю" }));
    expect(screen.getByRole("heading", { name: "Вы потеряете доступ к покупкам:" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Точно удалить?" })).toBeInTheDocument();
    expect(screen.getByTestId("delete-profile-confirm-backdrop").className).toContain("bg-black/50");

    fireEvent.click(screen.getByTestId("delete-profile-confirm-backdrop"));
    expect(screen.queryByRole("heading", { name: "Точно удалить?" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Вы потеряете доступ к покупкам:" })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Я понимаю" }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(windowKeyHandler).not.toHaveBeenCalled();
    expect(screen.queryByRole("heading", { name: "Точно удалить?" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Вы потеряете доступ к покупкам:" })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Я понимаю" }));
    fireEvent.popState(window);
    expect(screen.queryByRole("heading", { name: "Точно удалить?" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Вы потеряете доступ к покупкам:" })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    window.removeEventListener("keydown", windowKeyHandler);
  });

  it("does not close either modal while deleting", async () => {
    invokeApiMock.mockResolvedValue({ purchases: [ALL_ACCESS_PURCHASES[0]] });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const onClose = vi.fn();
    const { rerender } = render(
      <QueryClientProvider client={queryClient}>
        <LanguageProvider>
          <DeleteProfileDialog
            open
            profileId="buyer-1"
            profileType="buyer"
            deleting={false}
            onClose={onClose}
            onConfirmDelete={vi.fn().mockResolvedValue(false)}
          />
        </LanguageProvider>
      </QueryClientProvider>,
    );

    expect(await screen.findByRole("heading", { name: "Вы потеряете доступ к покупкам:" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Я понимаю" }));

    rerender(
      <QueryClientProvider client={queryClient}>
        <LanguageProvider>
          <DeleteProfileDialog
            open
            profileId="buyer-1"
            profileType="buyer"
            deleting
            onClose={onClose}
            onConfirmDelete={vi.fn().mockResolvedValue(false)}
          />
        </LanguageProvider>
      </QueryClientProvider>,
    );

    fireEvent.click(screen.getByTestId("delete-profile-confirm-backdrop"));
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.popState(window);
    expect(screen.getByRole("heading", { name: "Точно удалить?" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Вы потеряете доступ к покупкам:" })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("shows delete block for sole buyer profile, hides it for teacher, and logs out after deleting sole buyer", async () => {
    invokeApiMock.mockImplementation(async (_fn: string, body: Record<string, unknown>) => {
      if (body.action === "delete_profile_status") return { purchases: [] };
      if (body.action === "delete_profile") return { ok: true, deletedProfileId: "buyer-1", session: null, profiles: [] };
      return {};
    });

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    queryClient.setQueryData(["simple-purchases"], [{ id: "old-purchase" }]);
    queryClient.setQueryData(["direct-threads"], [{ id: "old-chat" }]);

    const teacherView = render(
      <MemoryRouter>
        <QueryClientProvider client={queryClient}>
          <LanguageProvider>
            <AccountSettingsView role="teacher" displayName="Учитель" />
          </LanguageProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    );
    expect(screen.queryByRole("button", { name: "Удалить профиль" })).toBeNull();
    teacherView.unmount();

    render(
      <MemoryRouter>
        <QueryClientProvider client={queryClient}>
          <LanguageProvider>
            <AccountSettingsView role="buyer" displayName="Али" />
          </LanguageProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    );

    const deleteButton = screen.getByRole("button", { name: "Удалить профиль" });
    expect(deleteButton).not.toBeDisabled();
    fireEvent.click(deleteButton);
    expect(await screen.findByRole("heading", { name: "Точно удалить?" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Да" }));

    await waitFor(() => {
      expect(logoutMock).toHaveBeenCalledTimes(1);
      expect(navigateMock).toHaveBeenCalledWith("/", { replace: true });
      expect(queryClient.getQueryData(["simple-purchases"])).toBeUndefined();
      expect(queryClient.getQueryData(["direct-threads"])).toBeUndefined();
    });
  });

  it("switches to seller profile and clears cache when another profile exists", async () => {
    const sellerSession = {
      token: "tok-seller",
      creatorName: "seller_login",
      accountType: "course_creator",
      profileType: "creator",
      profileId: "seller-1",
      displayName: "Школа",
      handle: "school",
    };
    const remaining = [{ id: "seller-1", type: "creator", displayName: "Школа", createdAt: "2026-12-01T00:00:00Z" }];
    authState.profiles = [
      { id: "buyer-1", type: "buyer", displayName: "Али", createdAt: "2026-12-01T00:00:00Z" },
      ...remaining,
    ];
    invokeApiMock.mockImplementation(async (_fn: string, body: Record<string, unknown>) => {
      if (body.action === "delete_profile_status") return { purchases: [] };
      if (body.action === "delete_profile") {
        return { ok: true, deletedProfileId: "buyer-1", session: sellerSession, profiles: remaining };
      }
      return {};
    });

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    queryClient.setQueryData(["simple-purchases"], [{ id: "old-purchase" }]);

    render(
      <MemoryRouter>
        <QueryClientProvider client={queryClient}>
          <LanguageProvider>
            <AccountSettingsView role="buyer" displayName="Али" />
          </LanguageProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Удалить профиль" }));
    expect(await screen.findByRole("heading", { name: "Точно удалить?" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Да" }));

    await waitFor(() => {
      expect(removeProfileMock).toHaveBeenCalledWith("buyer-1", sellerSession, remaining);
      expect(logoutMock).not.toHaveBeenCalled();
      expect(navigateMock).toHaveBeenCalledWith("/creator");
      expect(queryClient.getQueryData(["simple-purchases"])).toBeUndefined();
    });
  });
});
