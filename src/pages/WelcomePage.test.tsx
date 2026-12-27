import { useState } from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { LanguageProvider } from "@/contexts/LanguageContext";
import WelcomePage from "@/pages/WelcomePage";

const authState = vi.hoisted(() => ({
  status: "authenticated" as "authenticated" | "guest" | "loading",
  needsOnboarding: true,
  setStatus: null as null | ((next: "authenticated" | "guest" | "loading") => void),
}));
const logoutMock = vi.hoisted(() =>
  vi.fn(async () => {
    authState.setStatus?.("guest");
    await Promise.resolve();
  }),
);
const createProfileMock = vi.hoisted(() => vi.fn());
const invokeApiMock = vi.hoisted(() => vi.fn().mockResolvedValue({ nickname: "alex", exists: false }));

vi.mock("@/contexts/SimpleAuthContext", () => ({
  useSimpleAuth: () => {
    const [status, setStatus] = useState(authState.status);
    authState.setStatus = setStatus;
    return {
      status,
      needsOnboarding: authState.needsOnboarding,
      profileType: null,
      createProfile: createProfileMock,
      setProfileAvatar: vi.fn(),
      logout: logoutMock,
    };
  },
}));

vi.mock("@/lib/sessionApi", () => ({
  invokeApi: invokeApiMock,
}));

const renderWelcome = (initialEntry: string | { pathname: string; state?: unknown } = "/welcome") => {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <LanguageProvider>
        <MemoryRouter initialEntries={[initialEntry]}>
          <Routes>
            <Route path="/welcome" element={<WelcomePage />} />
            <Route path="/login" element={<div>login-page</div>} />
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
    authState.status = "authenticated";
    authState.needsOnboarding = true;
    authState.setStatus = null;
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

  it("navigates to background target instead of /login when logout sets status to guest synchronously", async () => {
    renderWelcome({
      pathname: "/welcome",
      state: { background: { pathname: "/", search: "", hash: "" } },
    });

    fireEvent.click(screen.getByTestId("welcome-modal-backdrop"));

    await waitFor(() => {
      expect(screen.getByText("home")).toBeInTheDocument();
    });
    expect(screen.queryByText("login-page")).toBeNull();
    expect(logoutMock).toHaveBeenCalledTimes(1);
  });
});
