import { useState, useEffect } from "react";

function detectPWA(): boolean {
  if (typeof window === "undefined") return false;
  const isStandalone = window.matchMedia("(display-mode: standalone)").matches;
  const isIOSStandalone = (navigator as any).standalone === true;
  const isAndroidTWA = document.referrer.includes("android-app://");
  return isStandalone || isIOSStandalone || isAndroidTWA;
}

export function usePWADetection(): boolean {
  const [isInstalled, setIsInstalled] = useState(detectPWA);

  useEffect(() => {
    setIsInstalled(detectPWA());

    const mediaQuery = window.matchMedia("(display-mode: standalone)");
    const handleChange = (e: MediaQueryListEvent) => {
      setIsInstalled(e.matches);
    };

    mediaQuery.addEventListener("change", handleChange);
    return () => mediaQuery.removeEventListener("change", handleChange);
  }, []);

  return isInstalled;
}
