import { useEffect, useState } from "react";
import { useSimpleAuth } from "@/contexts/SimpleAuthContext";
import { Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import NicknameField from "@/components/account/NicknameField";
import { useLanguage } from "@/contexts/LanguageContext";
import { invokeApi } from "@/lib/sessionApi";

/** One nickname per person: the same field for buyer and seller profiles. */
const NicknameSettings = () => {
  const { t, language } = useLanguage();
  const { nickname: current, setNickname } = useSimpleAuth();
  const [value, setValue] = useState(current ?? "");
  const [ok, setOk] = useState(false);
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  // Every opening starts from the saved nickname (an unsaved edit is dropped).
  useEffect(() => {
    setValue(current ?? "");
  }, [current]);

  const save = async () => {
    setSaving(true);
    setServerError(null);
    try {
      await invokeApi("manage-profile", {
        action: "set_nickname",
        nickname: value,
        profileId: localStorage.getItem("profile_id"),
        token: localStorage.getItem("creator_token") || "",
      });
      setNickname(value);
      toast.success(t("nicknameSaved"));
    } catch (err: unknown) {
      if ((err as Error)?.message?.includes("nickname_taken")) setServerError(t("nicknameTaken"));
      else toast.error({ en: "Could not save the nickname", kk: "Никнеймді сақтау мүмкін болмады", ru: "Не удалось сохранить никнейм" }[language]);
    } finally {
      setSaving(false);
    }
  };

  // ponytail: account without a nickname (legacy, no email) → nothing to edit.
  // While it loads (first sign-in on this device) the field is shown at once, locked.
  if (current === null) return null;

  return (
    <NicknameField
      id="settings-nickname"
      value={value}
      current={current}
      onChange={(next) => {
        setValue(next);
        setServerError(null);
      }}
      serverError={serverError}
      onValidityChange={setOk}
      disabled={current === undefined}
      className="pt-1"
      inputClassName="max-w-sm"
      action={
        value && value !== current ? (
          <Button type="button" size="sm" onClick={() => void save()} disabled={!ok || saving} className="rounded-xl px-4 shrink-0 h-10 min-h-0 disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <><Check className="h-4 w-4 mr-1.5" />{t("save")}</>}
          </Button>
        ) : null
      }
    />
  );
};

export default NicknameSettings;
