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
const rpcMock = vi.hoisted(() => vi.fn().mockResolvedValue({ data: true, error: null }));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: rpcMock,
  },
}));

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

vi.mock("@/lib/avatarImage", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/avatarImage")>();
  return {
    ...actual,
    cropToSquare: vi.fn().mockResolvedValue(new Blob(["cropped"], { type: "image/jpeg" })),
  };
});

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

  it("does not overwrite typed or cleared nickname when suggest_nickname resolves late", async () => {
    let resolveSuggest!: (value: { nickname: string; exists: boolean }) => void;
    invokeApiMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveSuggest = resolve;
        }),
    );

    const first = renderWelcome();
    fireEvent.click(screen.getByRole("button", { name: /^Курсы и коучинг/i }));

    const nickInput = (await waitFor(() => {
      const el = document.getElementById("profile-setup-nickname");
      expect(el).toBeInTheDocument();
      return el;
    })) as HTMLInputElement;

    fireEvent.change(nickInput, { target: { value: "my_nick" } });
    resolveSuggest({ nickname: "server_nick", exists: false });

    await waitFor(() => {
      expect(invokeApiMock).toHaveBeenCalledTimes(1);
    });
    expect(nickInput.value).toBe("my_nick");
    first.unmount();

    let resolveCleared!: (value: { nickname: string; exists: boolean }) => void;
    invokeApiMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveCleared = resolve;
        }),
    );

    renderWelcome();
    fireEvent.click(screen.getByRole("button", { name: /^Курсы и коучинг/i }));

    const clearedInput = (await waitFor(() => {
      const el = document.getElementById("profile-setup-nickname");
      expect(el).toBeInTheDocument();
      return el;
    })) as HTMLInputElement;

    fireEvent.change(clearedInput, { target: { value: "a" } });
    fireEvent.change(clearedInput, { target: { value: "" } });
    resolveCleared({ nickname: "server_nick", exists: false });

    await waitFor(() => {
      expect(invokeApiMock).toHaveBeenCalledTimes(2);
    });
    expect(clearedInput.value).toBe("");
  });

  it("closes only photo crop on Back and Escape while keeping name, nickname, and saved photo", async () => {
    const origCreateObjectURL = URL.createObjectURL;
    const origRevokeObjectURL = URL.revokeObjectURL;
    const origImage = globalThis.Image;
    let urlCounter = 0;
    URL.createObjectURL = vi.fn(() => `blob:test-${++urlCounter}`);
    URL.revokeObjectURL = vi.fn();

    class MockImage {
      naturalWidth = 800;
      naturalHeight = 800;
      complete = true;
      crossOrigin: string | null = null;
      referrerPolicy = "";
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      addEventListener(type: string, listener: EventListener) {
        if (type === "load") {
          Promise.resolve().then(() => listener(new Event("load")));
        }
      }
      removeEventListener() {}
      set src(_value: string) {
        this.onload?.();
      }
    }
    globalThis.Image = MockImage as unknown as typeof Image;

    try {
      renderWelcome();
      fireEvent.click(screen.getByRole("button", { name: /^Курсы и коучинг/i }));

      const nameInput = (await waitFor(() => {
        const el = document.getElementById("seller-setup-name");
        expect(el).toBeInTheDocument();
        return el;
      })) as HTMLInputElement;
      const nickInput = document.getElementById("profile-setup-nickname") as HTMLInputElement;

      fireEvent.change(nameInput, { target: { value: "My Studio" } });
      fireEvent.change(nickInput, { target: { value: "mystudio" } });

      const getFileInput = () => document.querySelector('input[type="file"]') as HTMLInputElement;
      const file1 = new File(["img1"], "first.png", { type: "image/png" });
      fireEvent.change(getFileInput(), { target: { files: [file1] } });

      expect(await screen.findByText("Настройка фото профиля")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Сохранить" }));

      expect(await screen.findByRole("button", { name: "Удалить" })).toBeInTheDocument();

      const file2 = new File(["img2"], "second.png", { type: "image/png" });
      fireEvent.change(getFileInput(), { target: { files: [file2] } });
      expect(await screen.findByText("Настройка фото профиля")).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Назад" }));

      await waitFor(() => {
        expect(screen.queryByText("Настройка фото профиля")).toBeNull();
      });
      expect(screen.getByRole("dialog", { name: "Оформите профиль" })).toBeInTheDocument();
      expect((document.getElementById("seller-setup-name") as HTMLInputElement).value).toBe("My Studio");
      expect((document.getElementById("profile-setup-nickname") as HTMLInputElement).value).toBe("mystudio");
      expect(screen.getByRole("button", { name: "Удалить" })).toBeInTheDocument();

      fireEvent.change(getFileInput(), { target: { files: [file2] } });
      expect(await screen.findByText("Настройка фото профиля")).toBeInTheDocument();

      fireEvent.keyDown(window, { key: "Escape" });

      await waitFor(() => {
        expect(screen.queryByText("Настройка фото профиля")).toBeNull();
      });
      expect(screen.getByRole("dialog", { name: "Оформите профиль" })).toBeInTheDocument();
      expect((document.getElementById("seller-setup-name") as HTMLInputElement).value).toBe("My Studio");
      expect((document.getElementById("profile-setup-nickname") as HTMLInputElement).value).toBe("mystudio");
      expect(screen.getByRole("button", { name: "Удалить" })).toBeInTheDocument();

      fireEvent.keyDown(window, { key: "Escape" });
      expect(await screen.findByRole("dialog", { name: "Выберите свою роль" })).toBeInTheDocument();
    } finally {
      URL.createObjectURL = origCreateObjectURL;
      URL.revokeObjectURL = origRevokeObjectURL;
      globalThis.Image = origImage;
    }
  });

  it("keeps seller name empty with IELTS Coach placeholder while autofilling nickname and submits both", async () => {
    createProfileMock.mockResolvedValueOnce({ path: "/creator" });
    renderWelcome();

    fireEvent.click(screen.getByRole("button", { name: /^Курсы и коучинг/i }));

    const nameInput = (await waitFor(() => {
      const el = document.getElementById("seller-setup-name");
      expect(el).toBeInTheDocument();
      return el;
    })) as HTMLInputElement;
    const nickInput = document.getElementById("profile-setup-nickname") as HTMLInputElement;

    await waitFor(() => {
      expect(nickInput.value).toBe("alex");
    });

    expect(nameInput.value).toBe("");
    expect(nameInput.placeholder).toBe("IELTS Coach");

    fireEvent.change(nameInput, { target: { value: "alex.coach" } });
    const continueBtn = screen.getByRole("button", { name: "Продолжить" });
    await waitFor(() => {
      expect(continueBtn).toBeEnabled();
    });
    fireEvent.click(continueBtn);

    await waitFor(() => {
      expect(createProfileMock).toHaveBeenCalledWith({
        profileType: "creator",
        displayName: "alex.coach",
        nickname: "alex",
      });
    });
  });
});
