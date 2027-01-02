import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/LanguageContext";
import { daysLabel } from "@/lib/serverMessages";
import { translations, type TranslationKey } from "@/lib/translations";
import { englishTranslations } from "@/lib/translations.en";
import { cn } from "@/lib/utils";
import type { SellerMode } from "@/lib/sellerModeClient";

export type TrialMode = "lesson" | "period";

export const TRIAL_DEFAULT_TEXT: Record<TrialMode, string> = {
  lesson: "Записаться на пробный урок",
  period: "Получить пробный доступ",
};

export interface TrialValue {
  enabled: boolean;
  mode: TrialMode;
  days: number;
  /** Button text on the storefront, per kind, so switching between them keeps what was typed. */
  texts: Record<TrialMode, string>;
}

/** «Курсы и коучинг» starts on «Период» (its first option); a teacher has only the trial lesson. */
export const emptyTrial = (sellerMode: SellerMode = "courses"): TrialValue => ({
  enabled: false,
  mode: sellerMode === "courses" ? "period" : "lesson",
  days: 7,
  texts: { ...TRIAL_DEFAULT_TEXT },
});

type TrialOption = { mode: TrialMode; title: TranslationKey; description: TranslationKey };

/**
 * The kinds of trial on offer: «Курсы и коучинг» — «Период», then «Консультация» (the trial
 * with permission); a school keeps «Урок / Консультация» and «Период». A teacher has no choice.
 */
const OPTIONS: Record<Exclude<SellerMode, "tutor">, TrialOption[]> = {
  courses: [
    { mode: "period", title: "trialModePeriod", description: "trialModePeriodNote" },
    { mode: "lesson", title: "trialModeConsultation", description: "trialModeConsultationNote" },
  ],
  school: [
    { mode: "lesson", title: "trialModeLesson", description: "trialModeLessonNote" },
    { mode: "period", title: "trialModePeriod", description: "trialModePeriodNote" },
  ],
};

/**
 * The untouched default text in any language: saved as "no text of the seller's own", so every
 * visitor sees the default in their own language.
 */
export const isDefaultTrialText = (text: string) => {
  const v = text.trim();
  return [translations.ru, translations.kk, englishTranslations].some(
    (lang) => v === lang.trialDefaultLesson || v === lang.trialDefaultPeriod || v === lang.trialDefaultConsultation,
  );
};

/** The default button texts in the seller's language: «Курсы и коучинг» invites to a consultation. */
export const trialDefaultTexts = (
  t: (key: TranslationKey) => string,
  sellerMode: SellerMode = "school",
): Record<TrialMode, string> => ({
  lesson: t(sellerMode === "courses" ? "trialDefaultConsultation" : "trialDefaultLesson"),
  period: t("trialDefaultPeriod"),
});

const DAY_PRESETS = [3, 7];

/**
 * "Бесплатный пробный" under the payment options: one trial for the whole product, applied to
 * every payment option. "Lesson" makes buying possible only with the seller's permission,
 * "Period" leaves buying free.
 */
const TrialSettings = ({
  value,
  onChange,
  sellerMode = "school",
}: {
  value: TrialValue;
  onChange: (next: TrialValue) => void;
  sellerMode?: SellerMode;
}) => {
  const { t, language } = useLanguage();
  const isTutor = sellerMode === "tutor";
  const set = (patch: Partial<TrialValue>) => onChange({ ...value, ...patch });
  // "Выбрать" lights up like the day buttons and opens the field for any number of days.
  const [customDays, setCustomDays] = useState(() => !DAY_PRESETS.includes(value.days));
  const daysInput = useRef<HTMLInputElement>(null);
  // A saved product with its own number of days arrives after the form opens.
  useEffect(() => {
    if (!DAY_PRESETS.includes(value.days)) setCustomDays(true);
  }, [value.days]);

  // An untouched default text follows the seller's interface language and mode; a teacher's
  // trial is always the lesson (an old «Период» trial of this profile becomes one).
  useEffect(() => {
    const local = trialDefaultTexts(t, sellerMode);
    const next = { ...value.texts };
    let changed = false;
    for (const mode of ["lesson", "period"] as TrialMode[]) {
      if (isDefaultTrialText(next[mode]) && next[mode] !== local[mode]) {
        next[mode] = local[mode];
        changed = true;
      }
    }
    const mode: TrialMode = isTutor ? "lesson" : value.mode;
    if (changed || mode !== value.mode) onChange({ ...value, mode, texts: next });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language, sellerMode, value.mode, value.texts.lesson, value.texts.period]);

  const buttonTextField = (mode: TrialMode) => (
    <div className="space-y-1.5">
      <Label className="text-xs text-muted-foreground sm:text-sm">{t("trialButtonText")}</Label>
      <Input
        value={value.texts[mode]}
        maxLength={60}
        onChange={(e) => set({ texts: { ...value.texts, [mode]: e.target.value } })}
        className="h-10 text-sm"
      />
    </div>
  );

  return (
    <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-3 sm:p-4" id="field-trial">
      <label className="flex cursor-pointer items-center justify-between gap-4">
        <span className="text-sm font-medium sm:text-base">{t(isTutor ? "trialFreeLesson" : "trialFree")}</span>
        <Switch checked={value.enabled} onCheckedChange={(enabled) => set({ enabled })} />
      </label>

      {value.enabled && isTutor && (
        <div className="space-y-3 border-t border-border/60 pt-3">
          <p className="text-xs text-muted-foreground sm:text-sm">{t("trialLessonNoteTutor")}</p>
          {buttonTextField("lesson")}
        </div>
      )}

      {value.enabled && !isTutor && (
        <div className="space-y-2 border-t border-border/60 pt-3" role="radiogroup">
          {OPTIONS[sellerMode].map((option) => {
            const selected = value.mode === option.mode;
            return (
              <div
                key={option.mode}
                className={cn(
                  "rounded-xl border p-3 transition-colors",
                  selected ? "border-primary bg-primary/5" : "border-border bg-card hover:bg-primary/5",
                )}
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => set({ mode: option.mode })}
                  className="flex w-full items-start gap-3 text-left"
                >
                  <span
                    className={cn(
                      "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border",
                      selected ? "border-primary bg-primary" : "border-muted-foreground/40",
                    )}
                  >
                    {selected && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
                  </span>
                  <span className="space-y-1">
                    <span className="block text-sm font-semibold text-foreground">{t(option.title)}</span>
                    <span className="block text-xs text-muted-foreground sm:text-sm">{t(option.description)}</span>
                  </span>
                </button>

                {selected && (
                  <div className="mt-3 space-y-3 pl-7">
                    {option.mode === "period" && (
                      <div className="space-y-1.5">
                        <Label className="text-xs text-muted-foreground sm:text-sm">{t("trialDuration")}</Label>
                        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                          {DAY_PRESETS.map((days) => (
                            <Button
                              key={days}
                              type="button"
                              size="sm"
                              variant={!customDays && value.days === days ? "default" : "toggle"}
                              onClick={() => {
                                setCustomDays(false);
                                set({ days });
                              }}
                              className="h-9 px-2.5 text-xs sm:px-3 sm:text-sm"
                            >
                              {daysLabel(days, language)}
                            </Button>
                          ))}
                          <Button
                            type="button"
                            size="sm"
                            variant={customDays ? "default" : "toggle"}
                            aria-pressed={customDays}
                            onClick={() => {
                              setCustomDays(true);
                              requestAnimationFrame(() => daysInput.current?.select());
                            }}
                            className="h-9 px-2.5 text-xs sm:px-3 sm:text-sm"
                          >
                            {t("trialDaysChoose")}
                          </Button>
                          {customDays && (
                            <div className="flex items-center gap-1 sm:gap-1.5">
                              <Input
                                ref={daysInput}
                                type="number"
                                min={1}
                                inputMode="numeric"
                                aria-label={t("trialDaysCount")}
                                value={value.days || ""}
                                onChange={(e) => set({ days: Math.max(0, Math.floor(Number(e.target.value) || 0)) })}
                                className="h-9 w-12 px-2 text-center text-sm sm:w-20"
                              />
                              <span className="text-xs text-muted-foreground sm:text-sm">{t("daysShort")}</span>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                    {buttonTextField(option.mode)}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default TrialSettings;
