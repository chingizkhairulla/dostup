import { useEffect, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useLanguage } from "@/contexts/LanguageContext";
import { supabase } from "@/integrations/supabase/client";
import { NICKNAME_MAX, nicknameError } from "@/lib/nickname";
import { cn } from "@/lib/utils";

type Status = "idle" | "checking" | "ok" | "taken";

interface NicknameFieldProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  /** The person's current nickname: shown as is, not checked. */
  current?: string | null;
  /** Error from saving (e.g. taken in a race), shown like the field's own errors. */
  serverError?: string | null;
  onValidityChange?: (ok: boolean, nickname: string) => void;
  disabled?: boolean;
  className?: string;
  inputClassName?: string;
  onBlur?: () => void;
  /** No spinner or check mark: settings save the field by themselves and show only errors. */
  quiet?: boolean;
}

const NicknameField = ({
  id,
  value,
  onChange,
  current,
  serverError,
  onValidityChange,
  disabled,
  className,
  inputClassName,
  onBlur,
  quiet,
}: NicknameFieldProps) => {
  const { t } = useLanguage();
  const [status, setStatus] = useState<Status>("idle");
  const formatError = value && value !== current ? nicknameError(value) : null;

  useEffect(() => {
    if (!value || value === current || nicknameError(value)) {
      setStatus("idle");
      onValidityChange?.(false, value);
      return;
    }
    let cancelled = false;
    setStatus("checking");
    onValidityChange?.(false, value);
    const timer = window.setTimeout(async () => {
      const { data, error } = await supabase.rpc("nickname_is_available", { p_nickname: value });
      if (cancelled) return;
      const ok = !error && data === true;
      setStatus(ok ? "ok" : "taken");
      onValidityChange?.(ok, value);
    }, 400);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [current, onValidityChange, value]);

  const error = formatError
    ? t(formatError)
    : status === "taken"
      ? t("nicknameTaken")
      : serverError || null;

  return (
    <div className={cn("space-y-2", className)}>
      <Label htmlFor={id}>{t("nicknameLabel")}</Label>
      <div className={cn("relative", inputClassName)}>
        <Input
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value.toLowerCase())}
          onBlur={onBlur}
          maxLength={NICKNAME_MAX}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          disabled={disabled}
          className={cn("pr-10 focus-visible:ring-offset-0", error && "border-destructive focus-visible:border-input focus-visible:ring-destructive")}
        />
        {/* Centering lives on the wrapper: animate-spin overrides the icon's own transform. */}
        {!quiet && (status === "checking" || (status === "ok" && !error)) && (
          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center">
            {status === "checking"
              ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
              : <Check className="h-4 w-4 text-success" />}
          </span>
        )}
      </div>
      {error && <p className="text-xs text-destructive animate-in fade-in">{error}</p>}
    </div>
  );
};

export default NicknameField;
