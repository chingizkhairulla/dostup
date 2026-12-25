import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { TooltipProvider } from "@/components/ui/tooltip";
import DeleteProfileDialog from "@/components/account/DeleteProfileDialog";

const invokeApiMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/sessionApi", () => ({
  invokeApi: invokeApiMock,
}));

function renderDialog(props: { onConfirmDelete?: () => Promise<boolean> } = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const onConfirmDelete = props.onConfirmDelete ?? vi.fn().mockResolvedValue(true);
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={queryClient}>
      <LanguageProvider>
        <TooltipProvider>
          <DeleteProfileDialog
            open
            profileId="seller-1"
            deleting={false}
            warningText="Это действие навсегда удалит этот профиль, продукты и пользователей."
            onClose={onClose}
            onConfirmDelete={onConfirmDelete}
          />
        </TooltipProvider>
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

  it("allows deleting when no active buyers remain", async () => {
    invokeApiMock.mockResolvedValue({ activeBuyers: 0, salesClosed: true });
    const { onConfirmDelete } = renderDialog();

    expect(await screen.findByText("Удалить профиль?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Удалить" }));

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
          <TooltipProvider>
            <DeleteProfileDialog
              open
              profileId="seller-1"
              deleting={false}
              warningText="warning"
              onClose={vi.fn()}
              onConfirmDelete={vi.fn().mockResolvedValue(true)}
            />
          </TooltipProvider>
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
});
