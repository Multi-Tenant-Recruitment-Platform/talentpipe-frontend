import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { notificationsApi } from '../api/notifications';
import { useAuth } from '../auth/AuthContext';
import { can } from '../auth/permissions';

/** How often the unread count is re-checked while the tab is on screen. */
export const POLL_INTERVAL_MS = 30_000;

interface NotificationsValue {
  /** Whether the signed-in person has an inbox at all: company members and candidates do. */
  enabled: boolean;
  unread: number;
  /** Changes whenever a list on screen may be out of date, so that it is read again. */
  revision: number;
  refresh: () => Promise<void>;
  /** Rejects if it could not be saved; the count is then unchanged. */
  markRead: (id: string) => Promise<void>;
  markAllRead: () => Promise<void>;
}

const NotificationsContext = createContext<NotificationsValue | null>(null);

/**
 * The unread count shared by the bell and the notifications page, kept current
 * without a reload: it is read again every half minute while the tab is
 * visible, and as soon as the tab comes back into view. A failed check keeps
 * the last known count and says nothing, because nobody asked for it.
 */
export function NotificationsProvider({ children }: Readonly<{ children: ReactNode }>) {
  const { user } = useAuth();
  const enabled = can(user, 'dashboard.view') || can(user, 'applications.viewOwn');
  const userId = enabled ? user?.id : undefined;
  const [unread, setUnread] = useState(0);
  const [revision, setRevision] = useState(0);
  // Only the latest answer counts: a slow one must not undo what was just marked as read.
  const latest = useRef(0);
  const known = useRef(0);

  const check = useCallback(async (changed: boolean) => {
    const request = ++latest.current;
    let count = known.current;
    try {
      count = await notificationsApi.unreadCount();
    } catch {
      // Kept as it was; the next check is half a minute away.
    }
    if (request !== latest.current) return;
    if (changed || count !== known.current) setRevision((n) => n + 1);
    known.current = count;
    setUnread(count);
  }, []);

  /** Someone else may sign in next: answers still on their way are no longer wanted. */
  const forget = useCallback(() => {
    latest.current++;
    known.current = 0;
    setUnread(0);
  }, []);

  useEffect(() => {
    if (!userId) return;
    void check(false);
    const poll = () => {
      if (document.visibilityState === 'visible') void check(false);
    };
    const timer = window.setInterval(poll, POLL_INTERVAL_MS);
    document.addEventListener('visibilitychange', poll);
    window.addEventListener('focus', poll);
    return () => {
      forget();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', poll);
      window.removeEventListener('focus', poll);
    };
  }, [userId, check, forget]);

  const value = useMemo<NotificationsValue>(
    () => ({
      enabled,
      unread,
      revision,
      refresh: () => check(false),
      markRead: async (id) => {
        await notificationsApi.markRead(id);
        await check(true);
      },
      markAllRead: async () => {
        await notificationsApi.markAllRead();
        await check(true);
      },
    }),
    [enabled, unread, revision, check],
  );

  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
}

export function useNotifications(): NotificationsValue {
  const value = useContext(NotificationsContext);
  if (!value) {
    throw new Error('useNotifications must be used inside a NotificationsProvider');
  }
  return value;
}
