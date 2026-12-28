import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppNotification, PageResponse } from '../api/types';
import { authContextMock, makeUser, setAuth } from '../test/authHarness';
import { DEMO_OWNER } from '../test/demoMembers';
import { makeNotification, pageOf } from '../test/notificationFixtures';

vi.mock('../auth/AuthContext', () => authContextMock);
interface Query {
  page: number;
  size: number;
  unreadOnly: boolean;
}
const list = vi.fn<(query: Query, signal?: AbortSignal) => Promise<PageResponse<AppNotification>>>();
const unreadCount = vi.fn<() => Promise<number>>();
const markRead = vi.fn<(id: string) => Promise<void>>();
const markAllRead = vi.fn<() => Promise<void>>();
vi.mock('../api/notifications', () => ({ notificationsApi: { list, unreadCount, markRead, markAllRead } }));

const { NotificationsPage } = await import('./NotificationsPage');
const { NotificationsProvider } = await import('../notifications/NotificationsContext');

/** A server with its own memory, so that marking as read really changes what it answers. */
let stored: AppNotification[];

function renderPage(entry = '/dashboard/notifications') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <NotificationsProvider>
        <NotificationsPage />
      </NotificationsProvider>
    </MemoryRouter>,
  );
}

const rows = async () => within(await screen.findByRole('list', { name: 'Your notifications' })).getAllByRole('listitem');

beforeEach(() => {
  vi.resetAllMocks();
  setAuth({ user: DEMO_OWNER, initializing: false });
  stored = [
    makeNotification({ id: 'n-1', applicantName: 'First Person' }),
    makeNotification({ id: 'n-2', applicantName: 'Second Person' }),
    makeNotification({ id: 'n-3', applicantName: 'Third Person', read: true }),
  ];
  list.mockImplementation(async ({ page, size, unreadOnly }) => {
    const all = stored.filter((n) => !unreadOnly || !n.read);
    return pageOf(all.slice(page * size, (page + 1) * size), {
      page,
      size,
      totalElements: all.length,
      totalPages: Math.ceil(all.length / size),
    });
  });
  unreadCount.mockImplementation(async () => stored.filter((n) => !n.read).length);
  markRead.mockImplementation(async (id) => {
    stored = stored.map((n) => (n.id === id ? { ...n, read: true } : n));
  });
  markAllRead.mockImplementation(async () => {
    stored = stored.map((n) => ({ ...n, read: true }));
  });
});

describe('NotificationsPage', () => {
  it('marks one as read without leaving the page', async () => {
    const user = userEvent.setup();
    renderPage();
    const [first] = await rows();

    await user.click(within(first).getByRole('button', { name: 'Mark as read' }));

    expect(markRead).toHaveBeenCalledWith('n-1');
    expect(await screen.findByRole('radio', { name: 'Unread (1)' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Mark as read' })).toHaveLength(1));
    expect(await rows()).toHaveLength(3);
  });

  it('narrows to the unread ones, and is all caught up once they are read', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByText('Unread (2)'));
    await waitFor(async () => expect(await rows()).toHaveLength(2));
    expect(screen.queryByText(/Third Person/)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Mark all as read' }));

    expect(await screen.findByText("You're all caught up")).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mark all as read' })).toBeDisabled();
  });

  it('pages through a long list, and steps back when the last page empties', async () => {
    const user = userEvent.setup();
    stored = Array.from({ length: 21 }, (_, i) => makeNotification({ id: `n-${i}`, applicantName: `Person ${i}` }));
    renderPage('/dashboard/notifications?view=unread&page=2');
    const [last] = await rows();
    expect(last).toHaveTextContent('Person 20');

    await user.click(within(last).getByRole('button', { name: 'Mark as read' }));

    await waitFor(async () => expect(await rows()).toHaveLength(20));
    expect(list).toHaveBeenLastCalledWith({ page: 0, size: 20, unreadOnly: true }, expect.anything());
  });

  it('says so when something could not be marked as read', async () => {
    const user = userEvent.setup();
    markRead.mockRejectedValue(new Error('offline'));
    renderPage();
    const [first] = await rows();
    await user.click(within(first).getByRole('button', { name: 'Mark as read' }));

    expect(await screen.findByRole('alert')).toHaveTextContent("We couldn't mark that as read");
    expect(screen.getAllByRole('button', { name: 'Mark as read' })).toHaveLength(2);
  });

  it('is the same page for a candidate, with their own words and links', async () => {
    setAuth({ user: makeUser({ role: 'CANDIDATE', tenantId: null, tenantName: null }) });
    stored = [
      makeNotification({
        type: 'APPLICATION_STATUS_CHANGED',
        applicantName: null,
        companyName: 'Acme',
        applicationStatus: 'SHORTLISTED',
      }),
    ];
    renderPage('/notifications');

    expect(await screen.findByRole('link', { name: /You made the shortlist/ })).toHaveAttribute(
      'href',
      '/applications?application=a-1',
    );
  });
});
