import { BellOutlined, CheckOutlined } from '@ant-design/icons';
import { Dropdown } from 'antd';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { Link } from 'react-router-dom';
import { apiErrorMessage } from '../../api/client';
import { useCan } from '../../auth/useCan';
import { notificationsPath } from '../../notifications/notifications';
import { useNotifications } from '../../notifications/NotificationsContext';
import { useNotificationList } from '../../notifications/useNotificationList';
import { EmptyState } from '../dashboard/EmptyState';
import { ErrorState, RowsSkeleton } from '../dashboard/ErrorState';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { popoverShell } from '../ui/classes';
import { usePopoverKeys } from '../ui/usePopoverKeys';
import { NotificationLink } from './NotificationLink';

/** The newest ones; the rest are on the notifications page. */
const SHOWN = 8;
const PANEL_ID = 'notifications-panel';

const TONES = {
  light: 'text-slate-600 hover:border-slate-200 hover:bg-canvas hover:text-slate-900',
  dark: 'text-slate-300 hover:border-slate-700 hover:bg-slate-800 hover:text-white',
} as const;

function NotificationsPanel({
  triggerRef,
  onClose,
}: Readonly<{ triggerRef: RefObject<HTMLButtonElement | null>; onClose: (restoreFocus: boolean) => void }>) {
  const allow = useCan();
  const { unread, refresh, markAllRead } = useNotifications();
  const { state, retry } = useNotificationList({ page: 0, size: SHOWN, unreadOnly: false });
  const [failed, setFailed] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const { onKeyDown, onBlur } = usePopoverKeys({ panelRef, triggerRef, onClose });

  useEffect(() => {
    // The badge must agree with the list being opened under it.
    void refresh();
    // After the popup has painted, or the focus lands on nothing.
    const frame = requestAnimationFrame(() => panelRef.current?.focus());
    return () => cancelAnimationFrame(frame);
    // Once per opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleMarkAll() {
    setFailed(null);
    // The button goes away once nothing is unread, so focus moves off it first.
    panelRef.current?.focus();
    try {
      await markAllRead();
    } catch (err: unknown) {
      setFailed(apiErrorMessage(err, "We couldn't mark them as read. Try again in a moment."));
    }
  }

  let body;
  if (state.status === 'loading') {
    body = (
      <div className="px-4">
        <RowsSkeleton rows={4} avatar label="Loading your notifications…" />
      </div>
    );
  } else if (state.status === 'error') {
    body = <ErrorState title="Couldn't load your notifications" description={state.message} onRetry={retry} />;
  } else if (state.page.content.length === 0) {
    body = (
      <EmptyState icon={BellOutlined} title="No notifications yet" description="We'll tell you here when something needs your attention." />
    );
  } else {
    body = (
      <ul className="m-0 flex list-none flex-col gap-0.5 p-1.5">
        {state.page.content.map((notification) => (
          <li key={notification.id} className="flex">
            <NotificationLink notification={notification} onOpen={() => onClose(false)} />
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div
      id={PANEL_ID}
      ref={panelRef}
      role="dialog"
      aria-label="Notifications"
      tabIndex={-1}
      className={`w-95 max-w-[calc(100vw-2rem)] outline-none ${popoverShell}`}
      onKeyDown={onKeyDown}
      onBlur={onBlur}
    >
      <div className="flex min-h-13 items-center justify-between gap-3 border-b border-slate-100 px-4 py-2">
        <h2 className="m-0 text-body font-semibold text-slate-900">Notifications</h2>
        {unread > 0 && (
          <Button variant="ghost" size="sm" icon={<CheckOutlined aria-hidden />} onClick={() => void handleMarkAll()}>
            Mark all as read
          </Button>
        )}
      </div>
      {failed && (
        <div className="px-3 pt-3">
          <Alert tone="error">{failed}</Alert>
        </div>
      )}
      <div className="max-h-[min(28rem,60vh)] overflow-y-auto">{body}</div>
      <div className="border-t border-slate-100 p-1.5">
        <Link
          to={notificationsPath(allow)}
          onClick={() => onClose(false)}
          className="flex h-10 items-center justify-center rounded-lg text-small font-semibold text-primary-700 no-underline hover:bg-canvas focus-visible:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary-600"
        >
          See all notifications
        </Link>
      </div>
    </div>
  );
}

/**
 * The bell in both headers, beside the account menu: how many notifications
 * are unread, and the newest ones when opened.
 */
export function NotificationBell({ tone = 'light' }: Readonly<{ tone?: 'light' | 'dark' }>) {
  const { enabled, unread } = useNotifications();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  if (!enabled) return null;

  function close(restoreFocus: boolean) {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  }

  return (
    <Dropdown
      open={open}
      onOpenChange={setOpen}
      trigger={['click']}
      placement="bottomRight"
      // The account menu sits to its right, so on a phone the panel slides along to stay on the screen.
      align={{ overflow: { shiftX: true, adjustY: true } }}
      // Read again each time it opens.
      destroyOnHidden
      popupRender={() => <NotificationsPanel triggerRef={triggerRef} onClose={close} />}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? PANEL_ID : undefined}
        className={`relative flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-transparent bg-transparent p-0 transition-[background,border-color,color] duration-(--tp-motion-base) ease-standard focus-visible:border-primary-600 focus-visible:shadow-focus focus-visible:outline-none ${TONES[tone]}`}
      >
        <BellOutlined aria-hidden className="text-[20px]" />
        {unread > 0 && (
          <span
            aria-hidden="true"
            data-testid="unread-badge"
            className="absolute top-1 right-0.5 flex h-4.5 min-w-4.5 items-center justify-center rounded-pill bg-error px-1 text-[11px] leading-none font-semibold text-white tabular-nums"
          >
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
    </Dropdown>
  );
}
