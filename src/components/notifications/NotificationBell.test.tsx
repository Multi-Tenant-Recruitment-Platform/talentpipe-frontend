import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppNotification, PageResponse } from '../../api/types';
import { authContextMock, LocationProbe, makeUser, setAuth } from '../../test/authHarness';
import { DEMO_OWNER } from '../../test/demoMembers';
import { makeNotification, pageOf } from '../../test/notificationFixtures';

/** The bell: a live unread count, the newest notifications, and marking them as read. */

vi.mock('../../auth/AuthContext', () => authContextMock);
const list = vi.fn<(query: object, signal?: AbortSignal) => Promise<PageResponse<AppNotification>>>();
const unreadCount = vi.fn<() => Promise<number>>();
const markRead = vi.fn<(id: string) => Promise<void>>();
const markAllRead = vi.fn<() => Promise<void>>();
vi.mock('../../api/notifications', () => ({ notificationsApi: { list, unreadCount, markRead, markAllRead } }));

const { NotificationBell } = await import('./NotificationBell');
const { NotificationsProvider, POLL_INTERVAL_MS } = await import('../../notifications/NotificationsContext');

function renderBell() {
  return render(
    <MemoryRouter initialEntries={['/dashboard']}>
      <NotificationsProvider>
        <LocationProbe />
        <NotificationBell />
      </NotificationsProvider>
    </MemoryRouter>,
  );
}

const bell = () => screen.getByRole('button', { name: /^Notifications/ });
const panel = () => screen.findByRole('dialog', { name: 'Notifications' });

beforeEach(() => {
  setAuth({ user: DEMO_OWNER, initializing: false });
  unreadCount.mockResolvedValue(2);
  list.mockResolvedValue(pageOf([makeNotification(), makeNotification({ id: 'n-2', applicantName: 'Nimal Silva', read: true })]));
  markRead.mockResolvedValue();
  markAllRead.mockResolvedValue();
});

afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
});

describe('the unread count', () => {
  it('goes up by itself, without a reload', async () => {
    vi.useFakeTimers();
    renderBell();
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(bell()).toHaveAccessibleName('Notifications, 2 unread');

    unreadCount.mockResolvedValue(3);
    await act(() => vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS));

    expect(bell()).toHaveAccessibleName('Notifications, 3 unread');
    expect(screen.getByTestId('unread-badge')).toHaveTextContent('3');
  });

  it('is read again when the tab comes back into view, and keeps its value when that fails', async () => {
    renderBell();
    await waitFor(() => expect(bell()).toHaveAccessibleName('Notifications, 2 unread'));

    unreadCount.mockRejectedValue(new Error('offline'));
    fireEvent.focus(window);
    await waitFor(() => expect(unreadCount).toHaveBeenCalledTimes(2));

    expect(bell()).toHaveAccessibleName('Notifications, 2 unread');
  });

  it('shows no badge at zero, and stays small above ninety-nine', async () => {
    unreadCount.mockResolvedValue(0);
    const { unmount } = renderBell();
    await waitFor(() => expect(unreadCount).toHaveBeenCalled());
    expect(screen.queryByTestId('unread-badge')).not.toBeInTheDocument();
    expect(bell()).toHaveAccessibleName('Notifications');
    unmount();

    unreadCount.mockResolvedValue(150);
    renderBell();
    expect(await screen.findByTestId('unread-badge')).toHaveTextContent('99+');
  });

  it('is not asked for when nobody is signed in, or for someone without an inbox', () => {
    for (const user of [null, makeUser({ role: 'SUPER_ADMIN', tenantId: null })]) {
      setAuth({ user });
      const { unmount } = renderBell();
      expect(screen.queryByRole('button')).not.toBeInTheDocument();
      unmount();
    }
    expect(unreadCount).not.toHaveBeenCalled();
  });
});

describe('the panel', () => {
  it('lists the newest, says which are unread, and links to the full page', async () => {
    const user = userEvent.setup();
    renderBell();
    await user.click(bell());

    const opened = within(await panel());
    expect(await opened.findByRole('link', { name: /Unread: Kasun Perera applied/ })).toHaveAttribute(
      'href',
      '/dashboard/applicants/j-1/a-1',
    );
    expect(opened.getByRole('link', { name: /Nimal Silva applied/ })).not.toHaveAccessibleName(/Unread/);
    expect(opened.getByRole('link', { name: 'See all notifications' })).toHaveAttribute('href', '/dashboard/notifications');
    expect(bell()).toHaveAttribute('aria-expanded', 'true');
  });

  it('opens the item, marks it as read and brings the count down', async () => {
    const user = userEvent.setup();
    renderBell();
    await user.click(bell());
    const item = await screen.findByRole('link', { name: /Kasun Perera applied/ });
    unreadCount.mockResolvedValue(1);

    await user.click(item);

    expect(screen.getByTestId('location')).toHaveTextContent('/dashboard/applicants/j-1/a-1');
    expect(markRead).toHaveBeenCalledWith('n-1');
    await waitFor(() => expect(bell()).toHaveAccessibleName('Notifications, 1 unread'));
    expect(bell()).toHaveAttribute('aria-expanded', 'false');
  });

  it('opens the item even when it could not be marked as read', async () => {
    const user = userEvent.setup();
    markRead.mockRejectedValue(new Error('offline'));
    renderBell();
    await user.click(bell());
    await user.click(await screen.findByRole('link', { name: /Kasun Perera applied/ }));

    expect(screen.getByTestId('location')).toHaveTextContent('/dashboard/applicants/j-1/a-1');
    expect(bell()).toHaveAccessibleName('Notifications, 2 unread');
  });

  it('marks everything as read, then reads the list again', async () => {
    const user = userEvent.setup();
    renderBell();
    await user.click(bell());
    await screen.findByRole('link', { name: /Unread: Kasun Perera/ });
    unreadCount.mockResolvedValue(0);
    list.mockResolvedValue(pageOf([makeNotification({ read: true })]));

    await user.click(screen.getByRole('button', { name: 'Mark all as read' }));

    expect(markAllRead).toHaveBeenCalledOnce();
    await waitFor(() => expect(screen.queryByRole('link', { name: /Unread/ })).not.toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'Mark all as read' })).not.toBeInTheDocument();
    expect(bell()).toHaveAccessibleName('Notifications');
  });

  it('says so when marking everything as read fails', async () => {
    const user = userEvent.setup();
    markAllRead.mockRejectedValue(new Error('offline'));
    renderBell();
    await user.click(bell());
    await user.click(await screen.findByRole('button', { name: 'Mark all as read' }));

    expect(await screen.findByRole('alert')).toHaveTextContent("We couldn't mark them as read");
  });

  it('shows a notification that arrives while it is open', async () => {
    const user = userEvent.setup();
    renderBell();
    await user.click(bell());
    await screen.findByRole('link', { name: /Kasun Perera applied/ });

    unreadCount.mockResolvedValue(3);
    list.mockResolvedValue(pageOf([makeNotification({ id: 'n-3', applicantName: 'New Person' }), makeNotification()]));
    fireEvent.focus(window);

    expect(await screen.findByRole('link', { name: /New Person applied/ })).toBeInTheDocument();
  });

  it('offers another try when the list cannot be loaded, and explains an empty one', async () => {
    const user = userEvent.setup();
    list.mockRejectedValueOnce(new Error('offline'));
    list.mockResolvedValue(pageOf([]));
    renderBell();
    await user.click(bell());

    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No notifications yet')).toBeInTheDocument();
  });

  it('is usable from the keyboard: arrows step through it, Escape returns to the bell', async () => {
    const user = userEvent.setup();
    renderBell();
    await user.click(bell());
    const opened = await panel();
    await screen.findByRole('link', { name: /Kasun Perera applied/ });
    await waitFor(() => expect(opened).toHaveFocus());

    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('button', { name: 'Mark all as read' })).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('link', { name: /Kasun Perera applied/ })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(bell()).toHaveFocus();
    expect(bell()).toHaveAttribute('aria-expanded', 'false');
  });
});
