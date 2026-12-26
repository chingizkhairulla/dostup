import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useLanguage } from "@/contexts/LanguageContext";
import { useSimpleAuth } from "@/contexts/SimpleAuthContext";
import { useAutoSave } from "@/hooks/useAutoSave";
import { useBuyerName } from "@/hooks/useBuyerName";
import { invokeApi } from "@/lib/sessionApi";

const nameKey = (firstName: string, lastName: string) => JSON.stringify([firstName, lastName]);

/**
 * First and last name of the buyer profile. Both may stay empty here (a purchase asks for them);
 * the seller sees this same name in messages, the schedule and "Buyers".
 * Saved by itself, without a button.
 */
const BuyerNameSettings = () => {
  const { t } = useLanguage();
  const { setProfileName } = useSimpleAuth();
  // Fixed for the life of the form: an edit is saved to the profile it was made in.
  const [profileId] = useState(() => localStorage.getItem("profile_id"));
  const { name: saved, loaded, remember } = useBuyerName();
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  // Our own save comes back through `saved`: it must not overwrite what is being typed meanwhile.
  const ownSave = useRef<string | null>(null);

  useEffect(() => {
    if (!saved) return;
    if (ownSave.current === nameKey(saved.firstName, saved.lastName)) return;
    setFirstName(saved.firstName);
    setLastName(saved.lastName);
  }, [saved]);

  const value = nameKey(firstName.trim(), lastName.trim());
  const saveOnBlur = useAutoSave({
    value,
    canSave: Boolean(saved) && value !== nameKey(saved?.firstName ?? "", saved?.lastName ?? ""),
    save: async (key) => {
      const [first, last] = JSON.parse(key) as [string, string];
      try {
        const res = await invokeApi<{ displayName?: string | null }>("manage-profile", {
          action: "set_buyer_name",
          firstName: first,
          lastName: last,
          profileId,
          token: localStorage.getItem("creator_token") || "",
        });
        ownSave.current = key;
        remember({ firstName: first, lastName: last });
        if (res.displayName) setProfileName(res.displayName);
      } catch {
        toast.error(t("displayNameSaveError"));
      }
    },
  });

  return (
    <div className="pt-1">
      <div className="grid max-w-sm grid-cols-2 gap-3">
        <div className="space-y-2">
          <Label htmlFor="settings-first-name" className="text-sm font-medium">{t("firstName")}</Label>
          <Input
            id="settings-first-name"
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
            onBlur={saveOnBlur}
            maxLength={60}
            autoComplete="given-name"
            disabled={!loaded}
            className="rounded-xl focus-visible:ring-offset-0"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="settings-last-name" className="text-sm font-medium">{t("lastName")}</Label>
          <Input
            id="settings-last-name"
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
            onBlur={saveOnBlur}
            maxLength={60}
            autoComplete="family-name"
            disabled={!loaded}
            className="rounded-xl focus-visible:ring-offset-0"
          />
        </div>
      </div>
    </div>
  );
};

export default BuyerNameSettings;
