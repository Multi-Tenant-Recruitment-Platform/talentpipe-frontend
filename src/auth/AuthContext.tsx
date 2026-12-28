import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { ACCESS_DENIED_EVENT, api, refreshSession, SESSION_EXPIRED_EVENT } from '../api/client';
import { tokenStore } from '../api/tokenStore';
import type { AuthResponse, RegisterRequest, RegisterResponse, UserResponse } from '../api/types';
import {
  activeTenant,
  TENANT_MISMATCH_EVENT,
  watchCrossTabTenantChange,
  type TenantMismatchDetail,
} from '../tenant/activeTenant';

/** Why the last session ended, so the login page can explain itself. */
export type SessionEndReason = 'expired' | 'tenant-mismatch';

/**
 * Application auth state. The access token itself lives in the token store
 * (in memory); this context owns the user profile and the login/logout
 * transitions the UI reacts to.
 */
interface AuthContextValue {
  /** Authenticated user, or null when signed out. */
  user: UserResponse | null;
  /** True while the initial session restore (refresh-token exchange) runs. */
  initializing: boolean;
  /** Set when a session ended by itself rather than by the user logging out. */
  sessionEndReason: SessionEndReason | null;
  /** Forgets the reason once it has been shown, so it is not repeated on the next login. */
  clearSessionEndReason: () => void;
  /**
   * Signs in with email and password. When they fit more than one account it
   * rejects with `409 WORKSPACE_SELECTION_REQUIRED`; finish with
   * {@link selectWorkspace}.
   */
  login: (email: string, password: string) => Promise<UserResponse>;
  /** Second step of a sign-in that fitted several accounts: signs in to the chosen one. */
  selectWorkspace: (selectionToken: string, accountId: string) => Promise<UserResponse>;
  register: (request: RegisterRequest) => Promise<RegisterResponse>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/** How often a run of refusals may re-read the user's permissions. */
const PERMISSIONS_REREAD_MS = 5_000;

export function AuthProvider({ children }: Readonly<{ children: ReactNode }>) {
  const [user, setUser] = useState<UserResponse | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [sessionEndReason, setSessionEndReason] = useState<SessionEndReason | null>(null);

  const applyAuth = useCallback((auth: AuthResponse) => {
    // The refresh token is an HttpOnly cookie managed by the browser; only the
    // short-lived access token is held in memory.
    tokenStore.setAccessToken(auth.accessToken);
    // Stamp the workspace this session belongs to. Covers login and the
    // startup refresh alike, so a hard reload re-stamps from the authoritative
    // response. Null for candidates, which leaves the tenant guard inert.
    activeTenant.set(auth.user.tenantId);
    setUser(auth.user);
    setSessionEndReason(null);
  }, []);

  const clearAuth = useCallback(() => {
    tokenStore.clear();
    activeTenant.clear();
    setUser(null);
  }, []);

  // Restore the session on hard reload: the access token is memory-only, so
  // ask the backend to rotate the HttpOnly refresh cookie (sent automatically)
  // for a fresh access token once at startup. No cookie means a clean 401.
  useEffect(() => {
    let cancelled = false;
    async function restore() {
      // refreshSession is single-flight, so StrictMode's second mount (or a
      // cookie rotation racing another call) never spends the cookie twice.
      const refreshed = await refreshSession();
      if (cancelled) return;
      if (refreshed.status === 'ok') {
        applyAuth(refreshed.auth);
      } else if (refreshed.status === 'rejected') {
        clearAuth();
      }
      // Unavailable: nothing was cleared, so a later refresh can restore the session.
      setInitializing(false);
    }
    void restore();
    return () => {
      cancelled = true;
    };
  }, [applyAuth, clearAuth]);

  // The API client signals an unrecoverable 401 (refresh failed) here.
  useEffect(() => {
    const onExpired = () => {
      clearAuth();
      setSessionEndReason('expired');
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, [clearAuth]);

  // The server refused something the screen offered: the user's role may have
  // changed since they signed in. Read their permissions again, so menus and
  // buttons follow without a reload. One read at a time, and not more than
  // every few seconds however many requests are refused together.
  const permissionsReadAt = useRef(0);
  useEffect(() => {
    const onDenied = () => {
      const now = Date.now();
      if (!tokenStore.getAccessToken() || now - permissionsReadAt.current < PERMISSIONS_REREAD_MS) {
        return;
      }
      permissionsReadAt.current = now;
      api
        .get<UserResponse>('/auth/me')
        .then(({ data }) => setUser((current) => (current && current.id === data.id ? data : current)))
        .catch(() => {
          // A failed read leaves things as they were; the refusal is shown anyway.
        });
    };
    window.addEventListener(ACCESS_DENIED_EVENT, onDenied);
    return () => window.removeEventListener(ACCESS_DENIED_EVENT, onDenied);
  }, []);

  // A response arrived for another workspace, or another tab signed into one.
  // Ends the session locally and deliberately does NOT call /auth/logout: the
  // session state is exactly what we have stopped trusting.
  useEffect(() => {
    const onMismatch = (event: Event) => {
      if (import.meta.env.DEV) {
        console.error('[tenant] mismatch', (event as CustomEvent<TenantMismatchDetail>).detail);
      }
      clearAuth();
      setSessionEndReason('tenant-mismatch');
    };
    window.addEventListener(TENANT_MISMATCH_EVENT, onMismatch);
    const unwatch = watchCrossTabTenantChange();
    return () => {
      window.removeEventListener(TENANT_MISMATCH_EVENT, onMismatch);
      unwatch();
    };
  }, [clearAuth]);

  const login = useCallback(
    async (email: string, password: string) => {
      // Email and password alone, for company users and candidates alike: the
      // backend resolves which account they belong to. No workspace header.
      const { data } = await api.post<AuthResponse>('/auth/login', { email, password });
      applyAuth(data);
      return data.user;
    },
    [applyAuth],
  );

  const selectWorkspace = useCallback(
    async (selectionToken: string, accountId: string) => {
      // The token proves the password was checked against this account a
      // moment ago, so the password is not sent again.
      const { data } = await api.post<AuthResponse>('/auth/login/select', { selectionToken, accountId });
      applyAuth(data);
      return data.user;
    },
    [applyAuth],
  );

  const register = useCallback(async (request: RegisterRequest) => {
    const { data } = await api.post<RegisterResponse>('/auth/register', request);
    return data;
  }, []);

  const logout = useCallback(async () => {
    try {
      // The browser sends the HttpOnly refresh cookie; the server revokes it
      // and clears it in the response, even when the access token has expired.
      await api.post('/auth/logout');
    } catch {
      // Best effort — the server-side token expires regardless; the client
      // session is cleared either way.
    } finally {
      clearAuth();
    }
  }, [clearAuth]);

  const clearSessionEndReason = useCallback(() => setSessionEndReason(null), []);

  const value = useMemo(
    () => ({ user, initializing, sessionEndReason, clearSessionEndReason, login, selectWorkspace, register, logout }),
    [user, initializing, sessionEndReason, clearSessionEndReason, login, selectWorkspace, register, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
