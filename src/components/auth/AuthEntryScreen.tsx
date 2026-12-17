import { FormEvent } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useLanguage } from "@/contexts/LanguageContext";
import GoogleSignInButton from "@/components/auth/GoogleSignInButton";
import { AuthMark } from "@/components/auth/AuthMark";
import { getTestAccountEmail } from "@/lib/testAccounts";
import { LOGIN_CARD_CLASS } from "@/lib/loginModal";
import { cn } from "@/lib/utils";
import { Loader2, Mail } from "lucide-react";

interface AuthEntryScreenProps {
  email: string;
  onEmailChange: (value: string) => void;
  onContinue: (e: FormEvent) => void;
  onGoogle: () => void;
  sending?: boolean;
  googleLoading?: boolean;
}

const AuthEntryScreen = ({
  email,
  onEmailChange,
  onContinue,
  onGoogle,
  sending,
  googleLoading,
}: AuthEntryScreenProps) => {
  const { t } = useLanguage();
  const isTestLogin = Boolean(getTestAccountEmail(email));
  const canSubmit = isTestLogin || (email.trim().includes("@") && email.trim().length >= 3);
  const busy = sending || googleLoading;

  return (
    <Card className={cn(LOGIN_CARD_CLASS, "motion-safe:animate-fade-in")}>
      <CardContent className="space-y-5 px-6 pb-6 pt-14">
        <div className="flex flex-col items-center gap-7 text-center">
          <AuthMark variant="brand" className="h-9 w-auto object-center" />
          <h1 className="text-2xl font-bold leading-[1.25] tracking-tight">{t("authTagline")}</h1>
        </div>

        <form onSubmit={onContinue} className="space-y-3">
          <div className="relative">
            <Mail
              className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              id="entryEmail"
              type="text"
              autoComplete="username"
              inputMode="email"
              placeholder={t("email")}
              value={email}
              onChange={(e) => onEmailChange(e.target.value)}
              className="h-12 rounded-xl pl-11 focus-visible:ring-offset-0"
              autoFocus
              disabled={busy}
            />
          </div>
          <Button
            type="submit"
            variant="cta"
            size="lg"
            className="w-full bg-[#FF6B00]"
            disabled={busy || !canSubmit}
          >
            {sending ? (
              <span className="flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                {t("processing")}
              </span>
            ) : (
              t("continue")
            )}
          </Button>
        </form>

        <div className="flex items-center gap-3 text-xs uppercase tracking-wide text-muted-foreground">
          <span className="h-px flex-1 bg-border" />
          {t("or")}
          <span className="h-px flex-1 bg-border" />
        </div>

        <GoogleSignInButton loading={googleLoading} disabled={sending} onClick={onGoogle} />

        <p className="text-center text-[12px] leading-relaxed text-[#6B7280]">
          {t("authConsentPrefix")}{" "}
          <a
            href="/terms"
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2 hover:text-[#1F2328] focus-ring rounded-sm"
          >
            {t("authConsentTerms")}
          </a>{" "}
          {t("authConsentAnd")}{" "}
          <a
            href="/privacy"
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2 hover:text-[#1F2328] focus-ring rounded-sm"
          >
            {t("authConsentPrivacy")}
          </a>
        </p>
      </CardContent>
    </Card>
  );
};

export default AuthEntryScreen;
