import { api } from './client';
import type { AppNotification, PageResponse } from './types';

/**
 * The signed-in person's in-app notifications, for company members and
 * candidates alike. The server decides whose they are from the access token.
 */
export const notificationsApi = {
  async list(
    query: { page: number; size: number; unreadOnly: boolean },
    signal?: AbortSignal,
  ): Promise<PageResponse<AppNotification>> {
    const { data } = await api.get<PageResponse<AppNotification>>('/notifications', { params: query, signal });
    return data;
  },

  async unreadCount(): Promise<number> {
    const { data } = await api.get<{ count: number }>('/notifications/unread-count');
    return data.count;
  },

  async markRead(id: string): Promise<void> {
    await api.post(`/notifications/${encodeURIComponent(id)}/read`);
  },

  async markAllRead(): Promise<void> {
    await api.post('/notifications/read-all');
  },
};
