import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { AutoResizeTextarea } from "@/components/ui/AutoResizeTextarea";
import { useLanguage } from "@/contexts/LanguageContext";
import { invokeApi } from "@/lib/sessionApi";
import { toast } from "sonner";

const BIO_MAX_LENGTH = 500;
const AUTO_SAVE_DELAY_MS = 700;

function readCachedBio(profileId: string): string | null {
  if (!profileId || typeof window === "undefined") return null;
  try {
    return localStorage.getItem(`profile_bio_${profileId}`);
  } catch {
    return null;
  }
}

function writeCachedBio(profileId: string, bio: string) {
  if (!profileId || typeof window === "undefined") return;
  try {
    localStorage.setItem(`profile_bio_${profileId}`, bio);
  } catch {
    // private mode
  }
}

/**
 * Profile description. Shared by creator and online-school profiles, which are both rows in
 * `profiles`, so one card serves both; the buyer profile has one too, without the storefront note.
 */
const BioSettingsCard = ({ embedded = false }: { embedded?: boolean; storefrontNote?: boolean }) => {
  const inputId = useId();
  const profileId = localStorage.getItem("profile_id") || "";
  const { t } = useLanguage();
  const cached = readCachedBio(profileId);
  const [value, setValue] = useState(() => cached ?? "");
  const [initial, setInitial] = useState(() => cached ?? "");
  const [loading, setLoading] = useState(() => cached === null);
  const dirtyRef = useRef(false);
  const savingRef = useRef(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    invokeApi<{ bio?: string | null }>("manage-profile", {
      action: "get_handle",
      profileId,
      token: localStorage.getItem("creator_token") || "",
    })
      .then((data) => {
        if (!active) return;
        const bio = data.bio || "";
        writeCachedBio(profileId, bio);
        if (!dirtyRef.current) {
          setValue(bio);
          setInitial(bio);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [profileId]);

  const saveBio = useCallback(
    async (nextValue: string) => {
      if (savingRef.current || nextValue === initial) return;
      savingRef.current = true;
      try {
        await invokeApi("manage-profile", {
          action: "set_bio",
          profileId,
          token: localStorage.getItem("creator_token") || "",
          bio: nextValue,
        });
        setInitial(nextValue);
        writeCachedBio(profileId, nextValue);
        dirtyRef.current = false;
      } catch {
        toast.error(t("sellerDescriptionError"));
      } finally {
        savingRef.current = false;
      }
    },
    [initial, profileId, t],
  );

  useEffect(() => {
    if (loading || value === initial) return;
    timerRef.current = window.setTimeout(() => {
      void saveBio(value);
    }, AUTO_SAVE_DELAY_MS);
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [loading, value, initial, saveBio]);

  const handleBlur = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (!loading && value !== initial) {
      void saveBio(value);
    }
  };

  const fields = (
    <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor={inputId} className="text-sm font-medium">{t("sellerDescriptionLabel")}</label>
          <span className="text-xs tabular-nums text-muted-foreground">
            {value.length} / {BIO_MAX_LENGTH}
          </span>
        </div>
        <AutoResizeTextarea
          id={inputId}
          value={value}
          onChange={(event) => {
            dirtyRef.current = true;
            setValue(event.target.value.slice(0, BIO_MAX_LENGTH));
          }}
          onBlur={handleBlur}
          rows={2}
          maxHeight={600}
          maxLength={BIO_MAX_LENGTH}
          disabled={loading}
          className="text-sm"
        />
    </div>
  );
  return embedded ? <section>{fields}</section> : <Card><CardContent className="pt-6">{fields}</CardContent></Card>;
};

export default BioSettingsCard;
