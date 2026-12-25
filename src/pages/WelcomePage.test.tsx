import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { LanguageProvider } from "@/contexts/LanguageContext";
import WelcomePage from "@/pages/WelcomePage";

const logoutMock = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
const createProfileMock = vi.hoisted(() => vi.fn());
const invokeApiMock = vi.hoisted(() => vi.fn().mockResolvedValue({ nickname: "alex", exists: false }));

vi.mock("@/contexts/SimpleAuthContext", () => ({
  useSimpleAuth: () => ({
    status: "authenticated",
    needsOnboarding: true,
    profileType: null,
    createProfile: createProfileMock,
    setProfileAvatar: vi.fn(),
    logout: logoutMock,
  }),
}));

vi.mock("@/lib/sessionApi", () => ({
  invokeApi: invokeApiMock,
}));

const renderWelcome = () => {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <LanguageProvider>
        <MemoryRouter initialEntries={["/welcome"]}>
          <Routes>
            <Route path="/welcome" element={<WelcomePage />} />
            <Route path="/" element={<div>home</div>} />
          </Routes>
        </MemoryRouter>
      </LanguageProvider>
    </QueryClientProvider>,
  );
};

describe("WelcomePage role selection modal", () => {
  beforeEach(() => {
    localStorage.setItem("language", "ru");
    logoutMock.mockClear();
    createProfileMock.mockReset();
    invokeApiMock.mockClear();
  });

  it("opens role selection modal first without Back and navigates to buyer setup", async () => {
    renderWelcome();

    expect(screen.getByRole("dialog", { name: "Выберите свою роль" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Назад" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Онлайн-школа/i })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Покупатель/i }));

    await waitFor(() => {
      expect(screen.getByRole("dialog", { name: "Оформите профиль" })).toBeInTheDocument();
    });
    expect(document.getElementById("profile-setup-nickname")).toBeInTheDocument();
    expect(document.getElementById("seller-setup-name")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Назад" }));
    expect(screen.getByRole("dialog", { name: "Выберите свою роль" })).toBeInTheDocument();
  });

  it("opens seller setup on creator choice and only signs out on backdrop click from role step", async () => {
    renderWelcome();

    fireEvent.click(screen.getByRole("button", { name: /^Курсы и коучинг/i }));

    await waitFor(() => {
      expect(document.getElementById("seller-setup-name")).toBeInTheDocument();
    });
    expect(document.getElementById("profile-setup-nickname")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("welcome-modal-backdrop"));
    expect(logoutMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Назад" }));
    fireEvent.click(screen.getByTestId("welcome-modal-backdrop"));

    await waitFor(() => {
      expect(logoutMock).toHaveBeenCalledTimes(1);
    });
  });
});
