/**
 * Token storage for the SPA.
 *
 * - ACCESS token: in memory only — it is short-lived (15 min) and keeping it
 *   out of storage removes the easiest XSS exfiltration target.
 * - REFRESH token: never stored in JavaScript. The backend puts it in an
 *   HttpOnly, Secure, SameSite cookie scoped to /api/v1/auth, so scripts (and
 *   therefore XSS) cannot read it. A page reload restores the session by
 *   calling POST /auth/refresh and letting the browser send that cookie.
 */

/** Older builds persisted the refresh token here; remove any leftover copy. */
const LEGACY_REFRESH_TOKEN_KEY = 'talentpipe.refreshToken';

let accessToken: string | null = null;

export const tokenStore = {
  getAccessToken(): string | null {
    return accessToken;
  },

  setAccessToken(token: string | null): void {
    accessToken = token;
  },

  clear(): void {
    accessToken = null;
    try {
      localStorage.removeItem(LEGACY_REFRESH_TOKEN_KEY);
    } catch {
      // Storage may be unavailable (private mode / SSR); nothing to clear.
    }
  },
};
