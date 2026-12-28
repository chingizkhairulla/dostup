import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import AuthSplash from "@/components/auth/AuthSplash";
import RoleSelectionScreen from "@/components/auth/RoleSelectionScreen";
import SellerProfileSetupScreen from "@/components/auth/SellerProfileSetupScreen";
import { useLanguage } from "@/contexts/LanguageContext";
import { useSimpleAuth } from "@/contexts/SimpleAuthContext";
import { invalidateAvatarQueries, uploadProfileAvatar } from "@/lib/avatarUpload";
import { consumeAuthNext, profileHomePath, type ProfileType } from "@/lib/creatorAuth";
import { readLoginBackground } from "@/lib/loginModal";
import { invokeApi } from "@/lib/sessionApi";
import { cn } from "@/lib/utils";

const NAME_TAKEN_MESSAGE = "Это название уже используется. Выберите другое.";

const WelcomePage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { t } = useLanguage();
  const { status, needsOnboarding, profileType, createProfile, setProfileAvatar, isLoggingOut, logout } = useSimpleAuth();
  const [step, setStep] = useState<"role" | "setup">("role");
  const [setupType, setSetupType] = useState<ProfileType | null>(null);
  const [saving, setSaving] = useState(false);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [nicknameError, setNicknameError] = useState<string | null>(null);
  const [suggestedNickname, setSuggestedNickname] = useState("");
  const [ownNickname, setOwnNickname] = useState<string | null>(null);
  const closingRef = useRef(false);
  const cancelCropRef = useRef<(() => boolean) | null>(null);

  useEffect(() => {
    if (status !== "authenticated" || !needsOnboarding) return;
    const token = localStorage.getItem("creator_token") || "";
    invokeApi<{ nickname?: string; exists?: boolean }>("create-profile", { action: "suggest_nickname", token })
      .then((res) => {
        setSuggestedNickname(res.nickname || "");
        setOwnNickname(res.exists ? res.nickname || null : null);
      })
      .catch(() => undefined);
  }, [status, needsOnboarding]);

  useEffect(() => {
    if (status === "loading" || saving || closingRef.current) return;
    if (status === "guest") {
      navigate(isLoggingOut() ? "/" : "/login", { replace: true });
      return;
    }
    if (!needsOnboarding && profileType) {
      navigate(profileHomePath(profileType, localStorage.getItem("creator_account_type")), { replace: true });
    }
  }, [isLoggingOut, navigate, needsOnboarding, profileType, saving, status]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  const closeAndSignOut = useCallback(async () => {
    if (saving || closingRef.current) return;
    closingRef.current = true;
    const background = readLoginBackground(location.state);
    const target = background ? `${background.pathname}${background.search}${background.hash}` : "/";
    await logout();
    navigate(target, { replace: true });
  }, [location.state, logout, navigate, saving]);

  const handleBack = useCallback(() => {
    if (saving) return;
    if (cancelCropRef.current?.()) return;
    setStep("role");
    setSetupType(null);
    setSetupError(null);
    setNicknameError(null);
  }, [saving]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      if (saving) return;
      if (step === "setup") {
        handleBack();
        return;
      }
      void closeAndSignOut();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [closeAndSignOut, handleBack, saving, step]);

  const handleRole = (type: ProfileType) => {
    setSetupType(type);
    setSetupError(null);
    setNicknameError(null);
    setStep("setup");
  };

  const handleSetup = async (displayName: string, avatarFile: File | null, nickname: string) => {
    if (!setupType) return;
    setSaving(true);
    setSetupError(null);
    setNicknameError(null);
    try {
      const result = await createProfile({ profileType: setupType, displayName, nickname });
      if ("error" in result) {
        if (result.error.includes("nickname_taken")) setNicknameError(t("nicknameTaken"));
        else if (result.error.includes("nickname_invalid")) setNicknameError(t("nicknameChars"));
        else setSetupError(result.error.includes("name_taken") ? NAME_TAKEN_MESSAGE : t("switchProfileError"));
        return;
      }
      if (avatarFile) {
        try {
          const url = await uploadProfileAvatar(avatarFile);
          setProfileAvatar(url);
          invalidateAvatarQueries(queryClient);
        } catch {
          toast.error(t("avatarSaveError"));
        }
      }
      const next = consumeAuthNext();
      navigate(setupType === "buyer" ? next || result.path : result.path, { replace: true });
    } finally {
      setSaving(false);
    }
  };

  if (status === "loading" || (!needsOnboarding && !saving)) {
    return <AuthSplash />;
  }

  return (
    <div
      className={cn(
        "fixed inset-0 z-50 flex justify-center sm:items-center sm:p-6",
        step === "setup" ? "items-stretch" : "items-center p-4",
      )}
    >
      <div
        data-testid="welcome-modal-backdrop"
        className="login-modal-backdrop absolute inset-0"
        onClick={() => {
          if (step === "role") void closeAndSignOut();
        }}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={step === "role" ? t("chooseYourRole") : t("sellerSetupTitle")}
        className={cn(
          "relative z-10 w-full max-h-full overflow-y-auto motion-safe:animate-fade-in sm:h-auto sm:max-w-md sm:rounded-2xl",
          step === "setup" ? "h-full" : "max-w-md rounded-2xl",
        )}
      >
        {step === "setup" && (
          <button
            type="button"
            onClick={handleBack}
            disabled={saving}
            className="absolute left-3 top-[max(0.75rem,env(safe-area-inset-top))] z-20 flex h-9 w-9 items-center justify-center rounded-xl text-[#1F2328] transition-colors hover:bg-[#F6F7F8] focus-ring disabled:opacity-50"
            aria-label={t("back")}
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
        )}
        {step === "setup" && setupType ? (
          <SellerProfileSetupScreen
            key={setupType}
            saving={saving}
            errorMessage={setupError}
            askName={setupType !== "buyer"}
            suggestedNickname={suggestedNickname}
            ownNickname={ownNickname}
            nicknameError={nicknameError}
            cancelCropRef={cancelCropRef}
            onContinue={(displayName, avatarFile, nickname) => void handleSetup(displayName, avatarFile, nickname)}
          />
        ) : (
          <RoleSelectionScreen compact types={["buyer", "creator"]} onSelect={handleRole} />
        )}
      </div>
    </div>
  );
};

export default WelcomePage;
