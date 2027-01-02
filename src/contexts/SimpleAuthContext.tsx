import { createContext, useContext, useEffect, useState, ReactNode, useCallback, useRef } from "react";
import { createProfileRequest } from "@/lib/sellerModeClient";
import { supabase } from "@/integrations/supabase/client";
import { invokeApi, SESSION_REJECTED_EVENT } from "@/lib/sessionApi";
import { buyerUserFromSession, clearAppSession, endServerSession, isStoredSessionExpired, parseProfileType, profileHomePath, readAuthEmail, readStoredAppSession, readStoredOnboardingSession, readStoredProfiles, storeCreatorSession, storeOnboardingSession, type AppProfile, type ProfileType, type SessionPayload, type StoredAppSession, type ProfileChoice } from "@/lib/creatorAuth";
import { ensureUserTimezoneDetected } from "@/lib/timezones";

export type AuthStatus = "loading" | "authenticated" | "guest";

interface SimpleUser {
  id: string;
  phone: string;
  name: string;
  role: "student" | "creator" | "teacher";
  created_at: string;
}

interface SimpleAuthContextType {
  user: SimpleUser | null;
  status: AuthStatus;
  loading: boolean;
  sessionToken: string | null;
  profileType: ProfileType | null;
  profiles: AppProfile[];
  /** Signed in, but the identity has no profile yet (role picker pending). */
  needsOnboarding: boolean;
  startOnboarding: (token: string, creatorName: string) => void;
  refreshSession: () => Promise<void>;
  applySession: (session: SessionPayload, expiresAt?: string | null) => void;
  switchProfile: (opts: {
    profileId?: string;
    createType?: ProfileChoice;
    displayName?: string;
  }) => Promise<{ path: string } | { error: string }>;
  createProfile: (opts: {
    profileType: ProfileType;
    displayName: string;
    nickname?: string;
  }) => Promise<{ path: string } | { error: string }>;
  setProfileAvatar: (url: string | null) => void;
  setProfileName: (name: string) => void;
  /** The person's nickname (one per account); undefined while loading, null if the account has none. */
  nickname: string | null | undefined;
  setNickname: (nickname: string) => void;
  removeProfile: (deletedId: string, newSession: SessionPayload | null, nextProfiles?: AppProfile[]) => void;
  /** True briefly during an explicit logout so route guards redirect to "/" instead of "/login". */
  isLoggingOut: () => boolean;
  logout: () => Promise<void>;
}

const SimpleAuthContext = createContext<SimpleAuthContextType | undefined>(undefined);

export const useSimpleAuth = () => {
  const context = useContext(SimpleAuthContext);
  if (context === undefined) {
    throw new Error("useSimpleAuth must be used within a SimpleAuthProvider");
  }
  return context;
};

const REJECTED_RECHECK_MS = 10_000;

interface SimpleAuthProviderProps {
  children: ReactNode;
}

type HydratedAuthState = {
  status: AuthStatus;
  user: SimpleUser | null;
  sessionToken: string | null;
  profileType: ProfileType | null;
  profiles: AppProfile[];
  needsOnboarding?: boolean;
};

function hydrateAuthState(): HydratedAuthState {
  if (typeof window === "undefined") {
    return {
      status: "loading",
      user: null,
      sessionToken: null,
      profileType: null,
      profiles: [],
    };
  }

  if (readAuthEmail() === "dostup.support@gmail.com" || isStoredSessionExpired()) {
    clearAppSession();
    return {
      status: "guest",
      user: null,
      sessionToken: null,
      profileType: null,
      profiles: [],
    };
  }

  const onboarding = readStoredOnboardingSession();
  if (onboarding) {
    return {
      status: "authenticated",
      user: null,
      sessionToken: onboarding.token,
      profileType: null,
      profiles: [],
      needsOnboarding: true,
    };
  }

  const stored = readStoredAppSession();
  if (!stored) {
    return {
      status: "guest",
      user: null,
      sessionToken: null,
      profileType: null,
      profiles: [],
    };
  }

  return {
    status: "authenticated",
    sessionToken: stored.token,
    profileType: stored.profileType,
    profiles: stored.profiles,
    user: stored.profileType === "buyer" ? buyerUserFromSession(stored) : null,
  };
}

function buyerFromStorage(): SimpleUser | null {
  const stored = readStoredAppSession();
  if (!stored || stored.profileType !== "buyer") return null;
  return buyerUserFromSession(stored);
}

export const SimpleAuthProvider = ({ children }: SimpleAuthProviderProps) => {
  const initial = hydrateAuthState();
  const [status, setStatus] = useState<AuthStatus>(initial.status);
  const [user, setUser] = useState<SimpleUser | null>(initial.user);
  const [sessionToken, setSessionToken] = useState<string | null>(initial.sessionToken);
  const [profileType, setProfileType] = useState<ProfileType | null>(initial.profileType);
  const [profiles, setProfiles] = useState<AppProfile[]>(initial.profiles);
  const [needsOnboarding, setNeedsOnboarding] = useState(Boolean(initial.needsOnboarding));
  // Cached so settings show it at once; refreshed from the server on every sign-in.
  const [nickname, setNicknameState] = useState<string | null | undefined>(() => localStorage.getItem("nickname") ?? undefined);
  const setNickname = useCallback((next: string) => {
    localStorage.setItem("nickname", next);
    setNicknameState(next);
  }, []);

  useEffect(() => {
    if (status !== "authenticated" || needsOnboarding || !sessionToken) return;
    let active = true;
    const activeProfileId = localStorage.getItem("profile_id") || "";
    invokeApi<{
      nickname?: string | null;
      bio?: string | null;
      firstName?: string | null;
      lastName?: string | null;
    }>("manage-profile", {
      action: "get_handle",
      profileId: activeProfileId || undefined,
      token: sessionToken,
    })
      .then((data) => {
        if (!active) return;
        if (data.nickname) setNickname(data.nickname);
        else setNicknameState(null);
        if (activeProfileId && typeof data.bio === "string") {
          localStorage.setItem(`profile_bio_${activeProfileId}`, data.bio);
        } else if (activeProfileId && data.bio === null) {
          localStorage.setItem(`profile_bio_${activeProfileId}`, "");
        }
        if (activeProfileId && (data.firstName !== undefined || data.lastName !== undefined)) {
          try {
            localStorage.setItem(
              `profile_buyer_name_${activeProfileId}`,
              JSON.stringify({ firstName: data.firstName || "", lastName: data.lastName || "" }),
            );
          } catch {
            // private mode
          }
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [needsOnboarding, sessionToken, setNickname, status]);
  const validating = useRef(false);
  const loggingOutRef = useRef(false);
  const isLoggingOut = useCallback(() => loggingOutRef.current, []);

  const setGuest = useCallback(() => {
    setUser(null);
    setSessionToken(null);
    setProfileType(null);
    setProfiles([]);
    setNeedsOnboarding(false);
    setStatus("guest");
  }, []);

  const startOnboarding = useCallback((token: string, creatorName: string) => {
    loggingOutRef.current = false;
    storeOnboardingSession(token, creatorName);
    setUser(null);
    setSessionToken(token);
    setProfileType(null);
    setProfiles([]);
    setNeedsOnboarding(true);
    setStatus("authenticated");
  }, []);

  const applyBuyer = useCallback((token: string, next: SimpleUser, nextProfiles: AppProfile[]) => {
    setNeedsOnboarding(false);
    setUser(next);
    setSessionToken(token);
    setProfileType("buyer");
    setProfiles(nextProfiles);
    setStatus("authenticated");
  }, []);

  const applyStoredSession = useCallback((stored: StoredAppSession) => {
    setNeedsOnboarding(false);
    setSessionToken(stored.token);
    setProfileType(stored.profileType);
    setProfiles(stored.profiles);
    if (stored.profileType === "buyer") {
      applyBuyer(stored.token, buyerUserFromSession(stored), stored.profiles);
      return;
    }
    setUser(null);
    setStatus("authenticated");
  }, [applyBuyer]);

  const applySession = useCallback((session: SessionPayload, expiresAt?: string | null) => {
    loggingOutRef.current = false;
    storeCreatorSession({
      token: session.token,
      creatorName: session.creatorName,
      accountType: session.accountType,
      profileType: session.profileType,
      profileId: session.profileId,
      displayName: session.displayName,
      handle: session.handle,
      createdAt: session.createdAt,
      profiles: session.profiles,
      expiresAt,
    });
    const nextProfiles = session.profiles ?? [];
    ensureUserTimezoneDetected();
    setNeedsOnboarding(false);
    setSessionToken(session.token);
    setProfileType(session.profileType);
    setProfiles(nextProfiles);
    if (session.profileType === "buyer") {
      applyBuyer(session.token, buyerUserFromSession({
        profileId: session.profileId,
        displayName: session.displayName ?? null,
        createdAt: session.createdAt ?? null,
      }), nextProfiles);
      return;
    }
    setUser(null);
    setStatus("authenticated");
  }, [applyBuyer]);

  const validateStoredSession = useCallback(async () => {
    if (readAuthEmail() === "dostup.support@gmail.com") {
      clearAppSession();
      setGuest();
      return;
    }

    const token = localStorage.getItem("creator_token");
    if (!token) {
      setGuest();
      return;
    }

    if (isStoredSessionExpired()) {
      clearAppSession();
      setGuest();
      return;
    }

    const storedType = parseProfileType(localStorage.getItem("profile_type"));
    const creatorName = localStorage.getItem("creator_name") || "";

    try {
      const { data, error } = await supabase.functions.invoke("validate-creator-session", {
        body: { token, creatorName },
      });

      if (error) {
        const cached = buyerFromStorage();
        if (cached) applyBuyer(token, cached, readStoredProfiles());
        else if (storedType) {
          setSessionToken(token);
          setProfileType(storedType);
          setStatus("authenticated");
        }
        return;
      }

      if (!data?.valid) {
        clearAppSession();
        setGuest();
        return;
      }

      if (data.needsOnboarding) {
        const onboardingToken = typeof data.newToken === "string" && data.newToken ? data.newToken : token;
        startOnboarding(onboardingToken, String(data.creatorName || creatorName));
        return;
      }

      // If server recovered the session via JWT fallback, use the new token
      const activeToken = typeof data.newToken === "string" && data.newToken ? data.newToken : token;
      const nextType = parseProfileType(data.profileType) || storedType;
      if (activeToken !== token && nextType && data.profileId && data.creatorName) {
        applySession({
          token: activeToken,
          creatorName: data.creatorName,
          accountType: data.accountType,
          profileType: nextType,
          profileId: data.profileId,
          displayName: data.displayName,
          handle: data.handle,
          createdAt: data.createdAt,
          profiles: data.profiles,
        });
        return;
      }

      const nextProfiles = (data.profiles as AppProfile[] | undefined) ?? readStoredProfiles();
      setNeedsOnboarding(false);
      setProfiles(nextProfiles);
      setProfileType(nextType);
      setSessionToken(activeToken);
      if (data.profileId) localStorage.setItem("profile_id", data.profileId);
      if (data.displayName?.trim()) {
        localStorage.setItem("profile_display_name", data.displayName.trim());
      } else if (nextType === "buyer") {
        localStorage.removeItem("profile_display_name");
      }
      if (data.profileType) localStorage.setItem("profile_type", data.profileType);
      if (typeof data.handle === "string" && data.handle) {
        localStorage.setItem("profile_handle", data.handle);
      } else if (data.handle === null || data.handle === "") {
        localStorage.removeItem("profile_handle");
      }
      if (nextProfiles.length) localStorage.setItem("identity_profiles", JSON.stringify(nextProfiles));

      if (nextType === "buyer") {
        const emailLocal = readAuthEmail().split("@")[0]?.trim() || "";
        const storedName = data.displayName?.trim() || localStorage.getItem("profile_display_name")?.trim() || "";
        applyBuyer(token, {
          id: data.profileId || localStorage.getItem("profile_id") || "",
          phone: "",
          name: storedName || emailLocal,
          role: "student",
          created_at: data.createdAt || localStorage.getItem("creator_created_at") || new Date().toISOString(),
        }, nextProfiles);
      } else {
        setUser(null);
        setStatus("authenticated");
      }
    } catch {
      const cached = buyerFromStorage();
      if (cached) applyBuyer(token, cached, readStoredProfiles());
      else if (storedType) {
        setSessionToken(token);
        setProfileType(storedType);
        setStatus("authenticated");
      }
    }
  }, [applyBuyer, applySession, setGuest, startOnboarding]);

  const refreshSession = useCallback(async () => {
    const stored = readStoredAppSession();
    if (stored) applyStoredSession(stored);
    await validateStoredSession();
  }, [applyStoredSession, validateStoredSession]);

  useEffect(() => {
    if (validating.current) return;
    validating.current = true;
    void validateStoredSession();
  }, [validateStoredSession]);

  useEffect(() => {
    let checkedAt = 0;
    const recheck = () => {
      if (Date.now() - checkedAt < REJECTED_RECHECK_MS) return;
      checkedAt = Date.now();
      void validateStoredSession();
    };
    window.addEventListener(SESSION_REJECTED_EVENT, recheck);
    return () => window.removeEventListener(SESSION_REJECTED_EVENT, recheck);
  }, [validateStoredSession]);

  const createProfile = async (opts: {
    profileType: ProfileType;
    displayName: string;
    nickname?: string;
  }) => {
    const token = localStorage.getItem("creator_token") || sessionToken || "";
    if (!token) return { error: "Unauthorized" };
    try {
      const { data, error } = await supabase.functions.invoke("create-profile", {
        body: {
          token,
          profileType: opts.profileType,
          displayName: opts.displayName,
          nickname: opts.nickname || undefined,
        },
      });
      if (error || !data?.success || !data.token || !data.profileType) {
        let errCode = String(data?.error || "");
        if (!errCode && error && typeof error === "object" && "context" in error) {
          try {
            const ctx = (error as any).context;
            if (typeof ctx?.json === "function") {
              const errJson = await ctx.json();
              if (errJson?.error) errCode = String(errJson.error);
            }
          } catch {
            // ignore
          }
        }
        return { error: errCode || String(error?.message || "Failed") };
      }
      storeCreatorSession({
        token: data.token,
        creatorName: data.creatorName,
        accountType: data.accountType,
        profileType: data.profileType,
        profileId: data.profileId,
        displayName: data.displayName,
        handle: data.handle ?? null,
        profiles: data.profiles,
      });
      ensureUserTimezoneDetected();
      const nextType = parseProfileType(data.profileType) || "buyer";
      setNeedsOnboarding(false);
      setProfileType(nextType);
      setProfiles((data.profiles as AppProfile[]) ?? []);
      if (nextType === "buyer") {
        applyBuyer(data.token, {
          id: data.profileId,
          phone: "",
          name: data.displayName || readAuthEmail().split("@")[0] || "",
          role: "student",
          created_at: localStorage.getItem("creator_created_at") || new Date().toISOString(),
        }, (data.profiles as AppProfile[]) ?? []);
      } else {
        setUser(null);
        setSessionToken(data.token);
        setStatus("authenticated");
      }
      return { path: profileHomePath(data.profileType, data.accountType) };
    } catch {
      return { error: "network_failure" };
    }
  };

  const switchProfile = async (opts: {
    profileId?: string;
    createType?: ProfileChoice;
    displayName?: string;
  }) => {
    const token = localStorage.getItem("creator_token") || sessionToken || "";
    if (!token) return { error: "Unauthorized" };
    try {
      const { data, error } = await supabase.functions.invoke("switch-profile", {
        body: {
          token,
          profileId: opts.profileId,
          // «Преподаватель» → a seller profile with its account in teacher mode.
          ...createProfileRequest(opts.createType),
          displayName: opts.displayName,
        },
      });
      if (error || !data?.success || !data.token || !data.profileType) {
        let errCode = String(data?.error || "");
        if (!errCode && error && typeof error === "object" && "context" in error) {
          try {
            const ctx = (error as any).context;
            if (typeof ctx?.json === "function") {
              const errJson = await ctx.json();
              if (errJson?.error) errCode = String(errJson.error);
            }
          } catch {
            // ignore
          }
        }
        return { error: errCode || String(error?.message || "Failed") };
      }
      storeCreatorSession({
        token: data.token,
        creatorName: data.creatorName,
        accountType: data.accountType,
        profileType: data.profileType,
        profileId: data.profileId,
        displayName: data.displayName,
        handle: data.handle ?? null,
        profiles: data.profiles,
      });
      const nextType = parseProfileType(data.profileType) || "buyer";
      setProfileType(nextType);
      setProfiles((data.profiles as AppProfile[]) ?? []);
      if (nextType === "buyer") {
        applyBuyer(data.token, {
          id: data.profileId,
          phone: "",
          name: data.displayName || data.creatorName,
          role: "student",
          created_at: localStorage.getItem("creator_created_at") || new Date().toISOString(),
        }, (data.profiles as AppProfile[]) ?? []);
      } else {
        setUser(null);
        setSessionToken(data.token);
        setStatus("authenticated");
      }
      return { path: profileHomePath(data.profileType, data.accountType) };
    } catch {
      return { error: "network_failure" };
    }
  };

  const removeProfile = useCallback((deletedId: string, newSession: SessionPayload | null, nextProfiles?: AppProfile[]) => {
    const remaining = (nextProfiles ?? readStoredProfiles()).filter((p) => p.id !== deletedId);
    if (newSession) {
      // The active profile was deleted: continue in the profile the server picked.
      applySession({ ...newSession, profiles: remaining });
      return;
    }
    setProfiles(remaining);
    try {
      localStorage.setItem("identity_profiles", JSON.stringify(remaining));
    } catch {
      // private mode
    }
  }, [applySession]);

  const logout = async () => {
    loggingOutRef.current = true;
    const ended = endServerSession();
    clearAppSession();
    setNicknameState(undefined);
    setGuest();
    try {
      await ended;
      await supabase.auth.signOut({ scope: "local" });
    } catch {
      // local sign-out is best-effort
    }
    window.setTimeout(() => {
      loggingOutRef.current = false;
    }, 500);
  };

  const setProfileAvatar = useCallback((url: string | null) => {
    const profileId = localStorage.getItem("profile_id");
    if (!profileId) return;
    setProfiles((prev) => {
      const next = prev.map((profile) =>
        profile.id === profileId ? { ...profile, avatarUrl: url } : profile,
      );
      try {
        localStorage.setItem("identity_profiles", JSON.stringify(next));
      } catch {
        // private mode
      }
      return next;
    });
  }, []);

  const setProfileName = useCallback((name: string) => {
    const profileId = localStorage.getItem("profile_id");
    localStorage.setItem("profile_display_name", name);
    setProfiles((prev) => {
      const next = prev.map((profile) =>
        profile.id === profileId
          ? { ...profile, displayName: name }
          : profile,
      );
      try {
        localStorage.setItem("identity_profiles", JSON.stringify(next));
      } catch {
        // private mode
      }
      return next;
    });
    setUser((prev) => (prev ? { ...prev, name } : prev));
  }, []);

  return (
    <SimpleAuthContext.Provider value={{
      user,
      status,
      loading: status === "loading",
      sessionToken,
      profileType,
      profiles,
      needsOnboarding,
      startOnboarding,
      refreshSession,
      applySession,
      switchProfile,
      createProfile,
      setProfileAvatar,
      setProfileName,
      nickname,
      setNickname,
      removeProfile,
      isLoggingOut,
      logout,
    }}>
      {children}
    </SimpleAuthContext.Provider>
  );
};
