import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useLanguage } from "@/contexts/LanguageContext";
import { useSimpleAuth } from "@/contexts/SimpleAuthContext";
import { LANGUAGE_CHOICE_KEY } from "@/lib/accountLanguage";
import { resolveLanguage, type Language } from "@/lib/translations";

async function syncLanguage(token: string, adopt: (language: Language) => void) {
  const signedOut = () => localStorage.getItem("creator_token") !== token;
  if (signedOut()) return;
  const choice = localStorage.getItem(LANGUAGE_CHOICE_KEY);
  const { data, error } = await supabase.functions.invoke("account-language", {
    body: { token, language: resolveLanguage(choice ?? localStorage.getItem("language")), chosen: choice !== null },
  });
  // Not saved: the choice stays and is sent again on the next opening.
  if (error || !data?.language) return;
  // Signed out or picked another language while waiting: this answer is out of date.
  if (signedOut() || localStorage.getItem(LANGUAGE_CHOICE_KEY) !== choice) return;
  localStorage.removeItem(LANGUAGE_CHOICE_KEY);
  adopt(resolveLanguage(data.language));
}

// One request at a time, so quick changes reach the account in the order they were made.
let queue = Promise.resolve();

/** Keeps the interface language the same on every device of a signed-in person. */
const AccountLanguageSync = () => {
  const { adoptLanguage, choices } = useLanguage();
  const { sessionToken } = useSimpleAuth();

  useEffect(() => {
    if (!sessionToken) return;
    const sync = () => {
      queue = queue.then(() => syncLanguage(sessionToken, adoptLanguage)).catch(() => undefined);
    };
    sync();
    // An installed app is usually brought back from the background rather than loaded again.
    const onVisible = () => {
      if (document.visibilityState === "visible") sync();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [adoptLanguage, choices, sessionToken]);

  return null;
};

export default AccountLanguageSync;
