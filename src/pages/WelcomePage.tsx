import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, LogOut } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import AuthSplash from "@/components/auth/AuthSplash";
import RoleSelectionScreen from "@/components/auth/RoleSelectionScreen";
import SellerProfileSetupScreen from "@/components/auth/SellerProfileSetupScreen";
import { useLanguage } from "@/contexts/LanguageContext";
import { useSimpleAuth } from "@/contexts/SimpleAuthContext";
import { invalidateAvatarQueries, uploadProfileAvatar } from "@/lib/avatarUpload";
import { invokeApi } from "@/lib/sessionApi";
import { consumeAuthNext, isPurchaseIntentPath, peekAuthNext, profileHomePath, type ProfileType } from "@/lib/creatorAuth";

const NAME_TAKEN_MESSAGE = "Это название уже используется. Выберите другое.";

/**
 * First screen for a signed-in identity without profiles: pick a role,
 * create that profile and open it.
 */
const WelcomePage = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { t } = useLanguage();
  const { status, needsOnboarding, profileType, createProfile, setProfileAvatar, logout } = useSimpleAuth();
  const [step, setStep] = useState<"role" | "setup">("role");
  const [setupType, setSetupType] = useState<ProfileType | null>(null);
  const [saving, setSaving] = useState(false);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [nicknameError, setNicknameError] = useState<string | null>(null);
  // The field is always there; it fills in when the suggestion (or the person's own nickname) arrives.
  const [suggestedNickname, setSuggestedNickname] = useState("");
  const [ownNickname, setOwnNickname] = useState<string | null>(null);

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
    if (status === "loading" || saving) return;
    if (status === "guest") {
      navigate("/login", { replace: true });
      return;
    }
    if (!needsOnboarding && profileType) {
      navigate(profileHomePath(profileType, localStorage.getItem("creator_account_type")), { replace: true });
    }
  }, [navigate, needsOnboarding, profileType, saving, status]);

  const handleRole = (type: ProfileType) => {
    setSetupType(type);
    setSetupError(null);
    setNicknameError(null);
    setStep("setup");
  };

  // Came from a product or its checkout: this person is buying, so skip the role picker.
  const autoBuyer = useRef(false);
  useEffect(() => {
    if (status !== "authenticated" || !needsOnboarding || autoBuyer.current) return;
    if (!isPurchaseIntentPath(peekAuthNext())) return;
    autoBuyer.current = true;
    handleRole("buyer");
  }, [status, needsOnboarding]);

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
      // A buyer usually signed in from a product page: return there. Sellers open their dashboard.
      const next = consumeAuthNext();
      navigate(setupType === "buyer" ? next || result.path : result.path, { replace: true });
    } finally {
      setSaving(false);
    }
  };

  const handleBack = () => {
    if (saving) return;
    setStep("role");
    setSetupType(null);
  };

  const handleSignOut = async () => {
    if (saving) return;
    await logout();
    navigate("/", { replace: true });
  };

  if (status === "loading" || (!needsOnboarding && !saving)) {
    return <AuthSplash />;
  }

  return (
    <div className="flex min-h-screen items-stretch justify-center bg-background sm:items-center sm:bg-muted/40 sm:p-6">
      {step === "role" && (
        <button
          type="button"
          onClick={() => void handleSignOut()}
          disabled={saving}
          className="fixed left-3 top-[max(0.75rem,env(safe-area-inset-top))] z-20 flex h-9 items-center gap-1.5 rounded-xl px-2 text-sm text-[#1F2328] transition-colors hover:bg-destructive/10 hover:text-destructive focus-ring disabled:opacity-50 sm:left-5 sm:top-5"
          aria-label={t("signOut")}
        >
          <LogOut className="h-4 w-4" />
          <span>{t("signOut")}</span>
        </button>
      )}
      <div className="relative flex w-full flex-col motion-safe:animate-fade-in sm:max-w-md">
        {step === "setup" && (
          <button
            type="button"
            onClick={handleBack}
            disabled={saving}
            className="absolute left-3 top-[max(0.75rem,env(safe-area-inset-top))] z-20 flex h-9 items-center gap-1.5 rounded-xl px-2 text-sm text-[#1F2328] transition-colors hover:bg-[#F6F7F8] focus-ring disabled:opacity-50"
            aria-label={t("back")}
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
        )}
        {step === "setup" && setupType ? (
          <SellerProfileSetupScreen
            saving={saving}
            errorMessage={setupError}
            askName={setupType !== "buyer"}
            suggestedNickname={suggestedNickname}
            ownNickname={ownNickname}
            nicknameError={nicknameError}
            onContinue={(displayName, avatarFile, nickname) => void handleSetup(displayName, avatarFile, nickname)}
          />
        ) : (
          <RoleSelectionScreen onSelect={handleRole} />
        )}
      </div>
    </div>
  );
};

export default WelcomePage;
