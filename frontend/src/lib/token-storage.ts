// Tokens live in localStorage so the SPA can call the API directly with a Bearer header.
// Trade-off: readable by injected scripts (XSS). The production-grade alternative is an httpOnly
// refresh-token cookie set by the API; see README "Security notes".

const ACCESS_KEY = "sbs.access_token";
const REFRESH_KEY = "sbs.refresh_token";

function safe<T>(fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

export const tokenStorage = {
  getAccess: () => safe(() => localStorage.getItem(ACCESS_KEY), null),
  getRefresh: () => safe(() => localStorage.getItem(REFRESH_KEY), null),
  set(access: string, refresh: string) {
    safe(() => {
      localStorage.setItem(ACCESS_KEY, access);
      localStorage.setItem(REFRESH_KEY, refresh);
    }, undefined);
  },
  clear() {
    safe(() => {
      localStorage.removeItem(ACCESS_KEY);
      localStorage.removeItem(REFRESH_KEY);
    }, undefined);
  },
};
