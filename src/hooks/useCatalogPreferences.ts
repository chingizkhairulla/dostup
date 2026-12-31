import { useCallback, useEffect, useState } from "react";
import { useSimpleAuth } from "@/contexts/SimpleAuthContext";
import { invokeApi } from "@/lib/sessionApi";
import type { CatalogInterest, CatalogPreferences, CatalogSortMode, ProductFormat } from "@/lib/catalog";
import {
  normalizeCatalogFormat,
  normalizeCatalogInterest,
  normalizeCatalogSort,
  readLocalCatalogPrefs,
  writeLocalCatalogPrefs,
} from "@/lib/catalogPreferences";

export function useCatalogPreferences(enabled = true) {
  const { status, sessionToken, needsOnboarding } = useSimpleAuth();
  const isAuthed = enabled && status === "authenticated" && Boolean(sessionToken) && !needsOnboarding;
  const [prefs, setPrefs] = useState<CatalogPreferences>(() => readLocalCatalogPrefs());
  const [loadedRemote, setLoadedRemote] = useState(false);

  useEffect(() => {
    if (!enabled || !isAuthed || !sessionToken) {
      setLoadedRemote(false);
      return;
    }
    let active = true;
    invokeApi<{ prefs?: Partial<CatalogPreferences> | null }>("manage-profile", {
      action: "get_catalog_prefs",
      token: sessionToken,
    })
      .then((res) => {
        if (!active) return;
        setLoadedRemote(true);
        if (!res?.prefs) return;
        const remote = res.prefs;
        setPrefs((prev) => {
          const next: CatalogPreferences = {
            lastCategorySlug:
              typeof remote.lastCategorySlug === "string" && remote.lastCategorySlug.trim()
                ? remote.lastCategorySlug.trim()
                : prev.lastCategorySlug,
            format: remote.format ? normalizeCatalogFormat(remote.format) : prev.format,
            sort: remote.sort ? normalizeCatalogSort(remote.sort) : prev.sort,
            lastInterest:
              remote.lastInterest !== undefined
                ? normalizeCatalogInterest(remote.lastInterest) ?? prev.lastInterest
                : prev.lastInterest,
          };
          writeLocalCatalogPrefs(next);
          return next;
        });
      })
      .catch(() => {
        if (active) setLoadedRemote(true);
      });
    return () => {
      active = false;
    };
  }, [isAuthed, sessionToken]);

  const updatePrefs = useCallback(
    (patch: Partial<CatalogPreferences>) => {
      setPrefs((prev) => {
        const next: CatalogPreferences = { ...prev, ...patch };
        writeLocalCatalogPrefs(next);
        return next;
      });
      if (isAuthed && sessionToken) {
        invokeApi("manage-profile", {
          action: "save_catalog_prefs",
          token: sessionToken,
          ...patch,
        }).catch(() => undefined);
      }
    },
    [isAuthed, sessionToken, enabled],
  );

  const setLastCategorySlug = useCallback(
    (slug: string | null) => updatePrefs({ lastCategorySlug: slug }),
    [updatePrefs],
  );

  const setFormat = useCallback(
    (format: ProductFormat) => updatePrefs({ format }),
    [updatePrefs],
  );

  const setSort = useCallback(
    (sort: CatalogSortMode) => updatePrefs({ sort }),
    [updatePrefs],
  );

  const recordInterest = useCallback(
    (interest: CatalogInterest) => {
      const normalized = normalizeCatalogInterest(interest);
      if (!normalized) return;
      updatePrefs({ lastInterest: normalized });
    },
    [updatePrefs],
  );

  return {
    prefs,
    loadedRemote,
    setLastCategorySlug,
    setFormat,
    setSort,
    recordInterest,
  };
}
