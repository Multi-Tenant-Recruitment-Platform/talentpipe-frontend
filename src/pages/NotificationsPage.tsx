import { BellOutlined, CheckOutlined } from '@ant-design/icons';
import { Flex, Pagination, Radio } from 'antd';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { apiErrorMessage } from '../api/client';
import { Card } from '../components/dashboard/Card';
import { EmptyState } from '../components/dashboard/EmptyState';
import { ErrorState, RowsSkeleton } from '../components/dashboard/ErrorState';
import { PageHeader } from '../components/dashboard/PageHeader';
import { NotificationLink } from '../components/notifications/NotificationLink';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { useNotifications } from '../notifications/NotificationsContext';
import { useNotificationList } from '../notifications/useNotificationList';

const PAGE_SIZE = 20;
const MARK_ERROR = "We couldn't mark that as read. Try again in a moment.";

/**
 * Everything the signed-in person has been told, newest first: the same page
 * for company members, inside the workspace, and for candidates, on the public
 * site. The filter and the page are in the address, so Back returns to them.
 */
export function NotificationsPage() {
  const [params, setParams] = useSearchParams();
  const unreadOnly = params.get('view') === 'unread';
  const page = Math.max(0, Math.trunc(Number(params.get('page')) || 1) - 1);
  const { unread, markRead, markAllRead } = useNotifications();
  const { state, retry } = useNotificationList({ page, size: PAGE_SIZE, unreadOnly });
  const [failed, setFailed] = useState<string | null>(null);

  function show(view: 'all' | 'unread', pageNumber = 1) {
    const next: Record<string, string> = {};
    if (view === 'unread') next.view = 'unread';
    if (pageNumber > 1) next.page = String(pageNumber);
    setParams(next, { replace: true });
  }

  // Marking the last ones on the last unread page leaves it empty: step back to one that isn't.
  const totalPages = state.status === 'ready' ? state.page.totalPages : null;
  const beyondEnd = totalPages !== null && page > 0 && page >= totalPages;
  useEffect(() => {
    if (beyondEnd) show(unreadOnly ? 'unread' : 'all', totalPages);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beyondEnd]);

  async function mark(action: () => Promise<void>) {
    setFailed(null);
    try {
      await action();
    } catch (err: unknown) {
      setFailed(apiErrorMessage(err, MARK_ERROR));
    }
  }

  let body;
  if (state.status === 'loading' || beyondEnd) {
    body = <RowsSkeleton rows={6} avatar label="Loading your notifications…" />;
  } else if (state.status === 'error') {
    body = <ErrorState title="Couldn't load your notifications" description={state.message} onRetry={retry} />;
  } else if (state.page.content.length === 0) {
    body = unreadOnly ? (
      <EmptyState icon={CheckOutlined} title="You're all caught up" description="You have read every notification." />
    ) : (
      <EmptyState
        icon={BellOutlined}
        title="No notifications yet"
        description="We'll tell you here when something needs your attention."
      />
    );
  } else {
    body = (
      <>
        <ul aria-label="Your notifications" className="m-0 list-none divide-y divide-slate-100 p-0">
          {state.page.content.map((notification) => (
            <li key={notification.id} className="flex flex-wrap items-center gap-2 py-1.5 sm:flex-nowrap">
              <NotificationLink notification={notification} />
              {!notification.read && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="ms-auto shrink-0"
                  onClick={() => void mark(() => markRead(notification.id))}
                >
                  Mark as read
                </Button>
              )}
            </li>
          ))}
        </ul>
        <Pagination
          className="mt-5 justify-end"
          current={page + 1}
          pageSize={PAGE_SIZE}
          total={state.page.totalElements}
          showSizeChanger={false}
          hideOnSinglePage
          onChange={(pageNumber) => show(unreadOnly ? 'unread' : 'all', pageNumber)}
        />
      </>
    );
  }

  return (
    <section>
      <PageHeader title="Notifications" subtitle="What has happened, and what is waiting for you." />

      <Flex wrap align="center" justify="space-between" gap={12} className="mb-5">
        <fieldset className="m-0 border-0 p-0">
          <legend className="sr-only">Which notifications</legend>
          <Radio.Group
            value={unreadOnly ? 'unread' : 'all'}
            onChange={(e) => show(e.target.value === 'unread' ? 'unread' : 'all')}
            optionType="button"
            buttonStyle="solid"
            options={[
              { value: 'all', label: 'All' },
              { value: 'unread', label: `Unread (${unread})` },
            ]}
          />
        </fieldset>
        <Button icon={<CheckOutlined aria-hidden />} disabled={unread === 0} onClick={() => void mark(markAllRead)}>
          Mark all as read
        </Button>
      </Flex>

      {failed && (
        <Alert tone="error" onDismiss={() => setFailed(null)} className="mb-5">
          {failed}
        </Alert>
      )}

      <Card>{body}</Card>
    </section>
  );
}
