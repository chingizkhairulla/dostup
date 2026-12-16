import { useEffect, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import NicknameField from "@/components/account/NicknameField";
import { useLanguage } from "@/contexts/LanguageContext";
import { invokeApi } from "@/lib/sessionApi";

/** One nickname per person: the same field for buyer and seller profiles. */
const NicknameSettings = () => {
  const { t, language } = useLanguage();
  const [current, setCurrent] = useState<string | null>(null);
  const [value, setValue] = useState("");
  const [ok, setOk] = useState(false);
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    invokeApi<{ nickname?: string | null }>("manage-profile", {
      action: "get_handle",
      profileId: localStorage.getItem("profile_id"),
      token: localStorage.getItem("creator_token") || "",
    })
      .then((data) => {
        if (!active || !data.nickname) return;
        setCurrent(data.nickname);
        setValue(data.nickname);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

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
      setCurrent(value);
      toast.success(t("nicknameSaved"));
    } catch (err: unknown) {
      if ((err as Error)?.message?.includes("nickname_taken")) setServerError(t("nicknameTaken"));
      else toast.error({ en: "Could not save the nickname", kk: "Никнеймді сақтау мүмкін болмады", ru: "Не удалось сохранить никнейм" }[language]);
    } finally {
      setSaving(false);
    }
  };

  // ponytail: no nickname loaded (legacy account without email) → nothing to edit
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
      className="pt-1"
      inputClassName="max-w-sm"
      action={
        ok && value !== current ? (
          <Button type="button" size="sm" onClick={() => void save()} disabled={saving} className="rounded-xl px-4 shrink-0 h-10">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <><Check className="h-4 w-4 mr-1.5" />{t("save")}</>}
          </Button>
        ) : null
      }
    />
  );
};

export default NicknameSettings;
