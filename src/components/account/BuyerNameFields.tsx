import { useEffect, useRef } from "react";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/contexts/LanguageContext";
import { nameChangeNote, type BuyerName } from "@/hooks/useBuyerName";

type Props = {
  firstName: string;
  lastName: string;
  onChange: (next: BuyerName) => void;
  /** The name saved in the profile: filled in at once and compared for the grey note. */
  saved: BuyerName | undefined;
  disabled?: boolean;
  inputClassName?: string;
};

/**
 * First and last name at a purchase or a trial: the same two fields as in the profile, no heading.
 * A change shows which part of the profile name will change.
 */
const BuyerNameFields = ({ firstName, lastName, onChange, saved, disabled, inputClassName = "h-12" }: Props) => {
  const { t } = useLanguage();
  const filled = useRef(false);

  useEffect(() => {
    if (filled.current || !saved) return;
    filled.current = true;
    if (!firstName && !lastName) onChange(saved);
  }, [saved, firstName, lastName, onChange]);

  const note = nameChangeNote(saved, firstName, lastName);

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-3">
        <Input
          aria-label={t("firstName")}
          placeholder={t("firstName")}
          value={firstName}
          onChange={(e) => onChange({ firstName: e.target.value, lastName })}
          maxLength={60}
          autoComplete="given-name"
          disabled={disabled}
          className={inputClassName}
        />
        <Input
          aria-label={t("lastName")}
          placeholder={t("lastName")}
          value={lastName}
          onChange={(e) => onChange({ firstName, lastName: e.target.value })}
          maxLength={60}
          autoComplete="family-name"
          disabled={disabled}
          className={inputClassName}
        />
      </div>
      {note && <p className="text-xs text-muted-foreground">{t(note)}</p>}
    </div>
  );
};

export default BuyerNameFields;
