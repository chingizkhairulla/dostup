import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { LanguageProvider } from "@/contexts/LanguageContext";
import DeleteProfileDialog from "@/components/account/DeleteProfileDialog";

const invokeApiMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/sessionApi", () => ({
  invokeApi: invokeApiMock,
  creatorCreds: () => ({ token: "tok-1", creatorName: "seller" }),
}));

function renderDialog(props: { onConfirmDelete?: () => Promise<boolean> } = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const onConfirmDelete = props.onConfirmDelete ?? vi.fn().mockResolvedValue(true);
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={queryClient}>
      <LanguageProvider>
        <DeleteProfileDialog
          open
          profileId="seller-1"
          deleting={false}
          onClose={onClose}
          onConfirmDelete={onConfirmDelete}
        />
      </LanguageProvider>
    </QueryClientProvider>,
  );
  return { onConfirmDelete, onClose };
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

  it("shows minimal confirmation with no and yes buttons and no close cross when no active buyers remain", async () => {
    invokeApiMock.mockResolvedValue({ activeBuyers: 0, salesClosed: true });
    const { onConfirmDelete, onClose } = renderDialog();

    expect(await screen.findByRole("heading", { name: "Точно удалить?" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Закрыть" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Нет" }));
    expect(onClose).toHaveBeenCalledTimes(1);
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
});
