import { useCallback, useEffect, useRef, useState } from "react";
import { useSimpleAuth } from "@/contexts/SimpleAuthContext";
import { toast } from "sonner";
import NicknameField from "@/components/account/NicknameField";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAutoSave } from "@/hooks/useAutoSave";
import { invokeApi } from "@/lib/sessionApi";

/** One nickname per person: the same field for buyer and seller profiles. Saved by itself once it is free. */
const NicknameSettings = () => {
  const { t, language } = useLanguage();
  const { nickname: current, setNickname } = useSimpleAuth();
  const [value, setValue] = useState(current ?? "");
  // The nickname that was checked and is free, so a newer, unchecked text is never sent.
  const [freeValue, setFreeValue] = useState<string | null>(null);
  const onValidityChange = useCallback((ok: boolean, nickname: string) => setFreeValue(ok ? nickname : null), []);
  const [serverError, setServerError] = useState<string | null>(null);
  const valueRef = useRef(value);
  valueRef.current = value;
  const currentRef = useRef(current);
  // Our own save comes back through `current`: it must not overwrite what is being typed meanwhile.
  const ownSave = useRef<string | null>(null);

  useEffect(() => {
    currentRef.current = current;
    if (current && ownSave.current === current) return;
    setValue(current ?? "");
  }, [current]);

  // It may have been changed on another device: ask again when settings open and when the app
  // comes back to the screen. Otherwise a phone kept the old one until the profile was switched.
  useEffect(() => {
    let active = true;
    const refresh = async () => {
      if (document.visibilityState !== "visible") return;
      const before = currentRef.current;
      const data = await invokeApi<{ nickname?: string | null }>("manage-profile", {
        action: "get_handle",
        profileId: localStorage.getItem("profile_id"),
        token: localStorage.getItem("creator_token") || "",
      }).catch(() => null);
      const untouched = currentRef.current === before && valueRef.current === (before ?? "");
      if (active && untouched && data?.nickname && data.nickname !== before) {
        ownSave.current = null;
        setNickname(data.nickname);
      }
    };
    void refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [setNickname]);

  const saveOnBlur = useAutoSave({
    value,
    canSave: Boolean(value) && value !== current && freeValue === value,
    save: async (nickname) => {
      setServerError(null);
      try {
        await invokeApi("manage-profile", {
          action: "set_nickname",
          nickname,
          profileId: localStorage.getItem("profile_id"),
          token: localStorage.getItem("creator_token") || "",
        });
        ownSave.current = nickname;
        setNickname(nickname);
      } catch (err: unknown) {
        if ((err as Error)?.message?.includes("nickname_taken")) setServerError(t("nicknameTaken"));
        else toast.error({ en: "Could not save the nickname", kk: "Никнеймді сақтау мүмкін болмады", ru: "Не удалось сохранить никнейм" }[language]);
      }
    },
  });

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
      onBlur={saveOnBlur}
      quiet
      serverError={serverError}
      onValidityChange={onValidityChange}
      disabled={current === undefined}
      className="pt-1"
      inputClassName="max-w-sm"
    />
  );
};

export default NicknameSettings;
