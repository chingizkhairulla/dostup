/**
 * Every browser tab stays in the account it signed in to, even when another tab opens a
 * different one. The account keys are read from the tab's own storage; localStorage only holds
 * the latest login, which a new tab starts with.
 */
const TOKEN_KEYS = ["creator_token", "moderator_token"];
const ACCOUNT_KEYS = new Set([
  ...TOKEN_KEYS,
  "creator_token_expires_at",
  "creator_name",
  "creator_last_name",
  "creator_account_type",
  "creator_created_at",
  "profile_type",
  "profile_id",
  "profile_display_name",
  "profile_handle",
  "identity_profiles",
  "nickname",
  "simple_session_token",
  "simple_user_id",
  "dostup_auth_email",
]);
const PREFIX = "tab-account:";
const STARTED = `${PREFIX}started`;

const lockName = (token: string) => `dostup-login:${token}`;

/** Marks a login as open in this tab for as long as the tab lives or until it changes. */
function holdLogin(token: string | null) {
  if (!token || !navigator.locks) return () => undefined;
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  void navigator.locks.request(lockName(token), { mode: "shared" }, () => held).catch(() => undefined);
  return release;
}

/** True when another open tab still works in this login, so signing out here must not end it there. */
export async function isLoginOpenElsewhere(token: string): Promise<boolean> {
  if (!navigator.locks?.query) return false;
  const { held = [] } = await navigator.locks.query();
  return held.filter((lock) => lock.name === lockName(token)).length > 1;
}

// Replacing the three Storage methods once covers every place in the app that reads the account.
export function keepAccountPerTab() {
  const { getItem, setItem, removeItem } = Storage.prototype;
  let shared: Storage;
  let tab: Storage;
  try {
    shared = window.localStorage;
    tab = window.sessionStorage;
    if (getItem.call(tab, STARTED) === null) {
      for (const key of ACCOUNT_KEYS) {
        const value = getItem.call(shared, key);
        if (value !== null) setItem.call(tab, PREFIX + key, value);
      }
      setItem.call(tab, STARTED, "1");
    }
  } catch {
    return; // Storage is blocked: there is nothing to keep apart.
  }

  const releases = new Map(TOKEN_KEYS.map((key) => [key, holdLogin(getItem.call(tab, PREFIX + key))]));
  const loginChanged = (key: string, token: string | null) => {
    if (!releases.has(key)) return;
    releases.get(key)?.();
    releases.set(key, holdLogin(token));
  };
  const isAccountKey = (storage: Storage, key: string) => storage === shared && ACCOUNT_KEYS.has(key);

  Storage.prototype.getItem = function (key) {
    return isAccountKey(this, key) ? getItem.call(tab, PREFIX + key) : getItem.call(this, key);
  };
  Storage.prototype.setItem = function (key, value) {
    if (isAccountKey(this, key)) {
      if (getItem.call(tab, PREFIX + key) !== String(value)) loginChanged(key, String(value));
      setItem.call(tab, PREFIX + key, value);
    }
    setItem.call(this, key, value);
  };
  Storage.prototype.removeItem = function (key) {
    if (!isAccountKey(this, key)) return removeItem.call(this, key);
    // The latest login may belong to another tab: leave it alone then.
    const tokenKey = key === "moderator_token" ? key : "creator_token";
    const latest = getItem.call(shared, tokenKey);
    if (latest === null || latest === getItem.call(tab, PREFIX + tokenKey)) removeItem.call(shared, key);
    loginChanged(key, null);
    removeItem.call(tab, PREFIX + key);
  };
}
