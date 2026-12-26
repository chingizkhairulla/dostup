import { useEffect, useRef, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useLanguage } from "@/contexts/LanguageContext";
import { useSimpleAuth } from "@/contexts/SimpleAuthContext";
import { useBuyerName } from "@/hooks/useBuyerName";
import { invokeApi } from "@/lib/sessionApi";

/**
 * First and last name of the buyer profile. Both may stay empty here (a purchase asks for them);
 * the seller sees this same name in messages, the schedule and "Buyers".
 */
const BuyerNameSettings = () => {
  const { t } = useLanguage();
  const { setProfileName } = useSimpleAuth();
  const { name: saved, loaded, remember } = useBuyerName();
  const [firstName, setFirstName] = useState(() => saved?.firstName ?? "");
  const [lastName, setLastName] = useState(() => saved?.lastName ?? "");
  const [saving, setSaving] = useState(false);
  const dirtyRef = useRef(false);

  useEffect(() => {
    if (!saved || dirtyRef.current) return;
    setFirstName(saved.firstName);
    setLastName(saved.lastName);
  }, [saved]);

  const changed = Boolean(saved) && (firstName.trim() !== saved?.firstName || lastName.trim() !== saved?.lastName);

  const save = async () => {
    setSaving(true);
    try {
      const next = { firstName: firstName.trim(), lastName: lastName.trim() };
      const res = await invokeApi<{ displayName?: string | null }>("manage-profile", {
        action: "set_buyer_name",
        ...next,
        profileId: localStorage.getItem("profile_id"),
        token: localStorage.getItem("creator_token") || "",
      });
      remember(next);
      dirtyRef.current = false;
      if (res.displayName) setProfileName(res.displayName);
      toast.success(t("displayNameSaved"));
    } catch {
      toast.error(t("displayNameSaveError"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3 pt-1">
      <div className="grid max-w-sm grid-cols-2 gap-3">
        <div className="space-y-2">
          <Label htmlFor="settings-first-name" className="text-sm font-medium">{t("firstName")}</Label>
          <Input
            id="settings-first-name"
            value={firstName}
            onChange={(e) => {
              dirtyRef.current = true;
              setFirstName(e.target.value);
            }}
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
            onChange={(e) => {
              dirtyRef.current = true;
              setLastName(e.target.value);
            }}
            maxLength={60}
            autoComplete="family-name"
            disabled={!loaded}
            className="rounded-xl focus-visible:ring-offset-0"
          />
        </div>
      </div>
      {changed && (
        <Button type="button" size="sm" onClick={() => void save()} disabled={saving} className="rounded-xl px-4">
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <><Check className="mr-1.5 h-4 w-4" />{t("save")}</>}
        </Button>
      )}
    </div>
  );
};

export default BuyerNameSettings;
