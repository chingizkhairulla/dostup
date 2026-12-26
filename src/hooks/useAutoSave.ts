import { useCallback, useEffect, useRef } from "react";

const AUTO_SAVE_DELAY_MS = 700;

type Options = {
  /** What is in the field now, ready to save. */
  value: string;
  /** False while there is nothing to save or the value may not be saved. */
  canSave: boolean;
  save: (value: string) => Promise<void>;
  delay?: number;
};

/**
 * Saves a settings field by itself: shortly after typing stops, when the field loses focus, and
 * when the window closes with an edit still waiting. Saves run one after another, so the last
 * typed value always wins. Returns the blur handler.
 */
export function useAutoSave({ value, canSave, save, delay = AUTO_SAVE_DELAY_MS }: Options) {
  const latest = useRef({ value, canSave, save });
  latest.current = { value, canSave, save };
  const running = useRef<string | null>(null);

  const flush = useCallback(async () => {
    if (running.current !== null) return;
    while (latest.current.canSave) {
      const next = latest.current.value;
      running.current = next;
      try {
        await latest.current.save(next);
      } finally {
        running.current = null;
      }
      // Typed on while it was being saved: the timer of that edit found us busy, so save it here.
      if (latest.current.value === next) return;
    }
  }, []);

  useEffect(() => {
    if (!canSave) return;
    const timer = window.setTimeout(() => void flush(), delay);
    return () => window.clearTimeout(timer);
  }, [value, canSave, delay, flush]);

  useEffect(() => () => void flush(), [flush]);

  return useCallback(() => void flush(), [flush]);
}
