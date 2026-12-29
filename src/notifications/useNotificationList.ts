import { useCallback, useEffect, useState } from 'react';
import { apiErrorMessage } from '../api/client';
import { notificationsApi } from '../api/notifications';
import type { AppNotification, PageResponse } from '../api/types';
import { useNotifications } from './NotificationsContext';

export type NotificationListState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; page: PageResponse<AppNotification> };

/**
 * One page of notifications, read again whenever the unread count changes or
 * something is marked as read. What is on screen stays there until the new
 * answer arrives, and outlives a failed refresh.
 */
export function useNotificationList({ page, size, unreadOnly }: { page: number; size: number; unreadOnly: boolean }) {
  const { revision } = useNotifications();
  const [state, setState] = useState<NotificationListState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    notificationsApi
      .list({ page, size, unreadOnly }, controller.signal)
      .then((answer) => {
        if (!controller.signal.aborted) setState({ status: 'ready', page: answer });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setState((current) =>
          current.status === 'ready'
            ? current
            : { status: 'error', message: apiErrorMessage(err, 'Check your connection and try again.') },
        );
      });
    return () => controller.abort();
  }, [page, size, unreadOnly, revision, attempt]);

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    setAttempt((n) => n + 1);
  }, []);

  return { state, retry };
}
