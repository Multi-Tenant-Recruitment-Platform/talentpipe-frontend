import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { tenantGuardInterceptor } from './tenantGuard';
import { tokenStore } from './tokenStore';
import type { AuthResponse } from './types';

/**
 * Shared Axios instance.
 *
 * - Attaches the in-memory access token to every request.
 * - On a 401, transparently calls POST /auth/refresh ONCE (single-flight
 *   across concurrent requests) and retries the original request. The refresh
 *   token travels only in the backend's HttpOnly cookie, never in JavaScript.
 *   A second 401, or a failed refresh, surfaces as a session-expired event
 *   that the AuthContext turns into a logout.
 * - On a 403 ACCESS_DENIED, announces that the signed-in user's permissions
 *   may have changed, so the AuthContext can re-read them.
 */

const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '/api/v1';

/** Fired when the session cannot be recovered; AuthContext listens for it. */
export const SESSION_EXPIRED_EVENT = 'talentpipe:session-expired';

/**
 * Fired when the server refuses something the screen offered. A role change
 * takes effect on the server at once, while the UI's permissions were read at
 * sign-in — this is the cue to read them again.
 */
export const ACCESS_DENIED_EVENT = 'talentpipe:access-denied';

export const api = axios.create({ baseURL: BASE_URL, withCredentials: true });

api.interceptors.request.use((config) => {
  const accessToken = tokenStore.getAccessToken();
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  return config;
});

/** Marker added to a request config after its one allowed retry. */
interface RetriableConfig extends InternalAxiosRequestConfig {
  _retried?: boolean;
}

/**
 * Single-flight guard: concurrent refreshes (a burst of 401s, or React
 * StrictMode invoking the startup restore effect twice) share ONE request.
 * That matters because refresh tokens rotate: a second parallel request with
 * the same cookie would be rejected and would sign the user back out.
 */
let refreshInFlight: Promise<AuthResponse | null> | null = null;

/** Rotates the HttpOnly refresh cookie once and returns the new session, or null. */
export function refreshSession(): Promise<AuthResponse | null> {
  if (!refreshInFlight) {
    refreshInFlight = api
      .post<AuthResponse>('/auth/refresh')
      .then(({ data }) => {
        tokenStore.setAccessToken(data.accessToken);
        return data;
      })
      .catch(() => {
        tokenStore.clear();
        return null;
      })
      .finally(() => {
        refreshInFlight = null;
      });
  }
  return refreshInFlight;
}

api.interceptors.response.use(undefined, async (error: AxiosError) => {
  const original = error.config as RetriableConfig | undefined;

  const isAuthAttempt =
    original?.url?.includes('/auth/login') || original?.url?.includes('/auth/refresh');

  if (error.response?.status === 401 && original && !original._retried && !isAuthAttempt) {
    original._retried = true;
    const refreshed = await refreshSession();
    if (refreshed) {
      original.headers.Authorization = `Bearer ${refreshed.accessToken}`;
      return api(original);
    }
    window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
  }

  if (
    error.response?.status === 403 &&
    !isAuthAttempt &&
    (error.response.data as { code?: string } | undefined)?.code === 'ACCESS_DENIED'
  ) {
    window.dispatchEvent(new Event(ACCESS_DENIED_EVENT));
  }

  // Throwing (rather than returning a rejected promise) preserves the
  // original stack trace through this async rejection handler.
  throw error;
});

// Cross-tenant tripwire. Registered last on purpose: axios runs response
// handlers in registration order, so nothing downstream can swallow or retry
// its rejection — a mismatch is terminal, never refreshed.
api.interceptors.response.use(tenantGuardInterceptor);

/**
 * Extracts the backend's uniform error envelope message, with a fallback.
 *
 * <p>Note that a TenantMismatchError is not an AxiosError, so it deliberately
 * falls through to the caller's fallback string. The user is being signed out
 * at that moment anyway — do not "fix" this by special-casing it here.</p>
 */
export function apiErrorMessage(err: unknown, fallback: string): string {
  if (axios.isAxiosError(err)) {
    const message = (err.response?.data as { message?: string } | undefined)?.message;
    if (message) {
      return message;
    }
  }
  return fallback;
}
