import { useEffect, useState } from "react";
import { useIsDesktop } from "@/hooks/use-mobile";

export const RAIL_COLLAPSED = 64;
export const RAIL_EXPANDED = 240;
export const RAIL_STORAGE_KEY = "dostup_nav_rail_expanded";
export const RAIL_CHANGE_EVENT = "dostup-nav-rail";

const readChoice = () => {
  try {
    return localStorage.getItem(RAIL_STORAGE_KEY);
  } catch {
    return null;
  }
};

export function useRailExpanded() {
  const isDesktop = useIsDesktop();
  const [choice, setChoice] = useState(readChoice);
  const expanded = choice === null ? isDesktop : choice !== "0";

  useEffect(() => {
    const read = () => setChoice(readChoice());
    const onStorage = (event: StorageEvent) => {
      if (event.key === RAIL_STORAGE_KEY) read();
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener(RAIL_CHANGE_EVENT, read);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(RAIL_CHANGE_EVENT, read);
    };
  }, []);

  const toggle = () => {
    const next = expanded ? "0" : "1";
    try {
      localStorage.setItem(RAIL_STORAGE_KEY, next);
    } catch {
      setChoice(next);
      return;
    }
    window.dispatchEvent(new Event(RAIL_CHANGE_EVENT));
  };

  return { expanded, width: expanded ? RAIL_EXPANDED : RAIL_COLLAPSED, toggle };
}
