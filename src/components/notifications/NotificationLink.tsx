import { Link } from 'react-router-dom';
import type { AppNotification } from '../../api/types';
import { useCan } from '../../auth/useCan';
import { describeNotification, notificationPath } from '../../notifications/notifications';
import { useNotifications } from '../../notifications/NotificationsContext';
import { formatRelativeTime } from '../../utils/format';

/** One notification: what happened, to which job and when. Opening it marks it as read. */
export function NotificationLink({
  notification,
  onOpen,
}: Readonly<{ notification: AppNotification; onOpen?: () => void }>) {
  const allow = useCan();
  const { markRead } = useNotifications();
  const { title, detail, icon: Glyph, tone } = describeNotification(notification, allow);
  const unread = !notification.read;

  function handleClick() {
    // The page opens whether or not this could be saved; if not, it simply stays unread.
    if (unread) markRead(notification.id).catch(() => undefined);
    onOpen?.();
  }

  return (
    <Link
      to={notificationPath(notification, allow)}
      onClick={handleClick}
      className="flex min-w-0 flex-1 items-start gap-3 rounded-lg px-3 py-2.5 text-slate-700 no-underline transition-colors duration-(--tp-motion-fast) hover:bg-canvas hover:text-slate-900 focus-visible:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary-600"
    >
      <span className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${tone}`}>
        <Glyph aria-hidden className="text-[16px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block text-small leading-snug text-slate-900 ${unread ? 'font-semibold' : 'font-medium'}`}>
          {unread && <span className="sr-only">Unread: </span>}
          {title}
        </span>
        <span className="mt-0.5 block text-caption text-slate-600">{detail}</span>
        <time dateTime={notification.createdAt} className="mt-0.5 block text-caption text-slate-500">
          {formatRelativeTime(notification.createdAt)}
        </time>
      </span>
      {unread && <span aria-hidden="true" className="mt-1.5 size-2 shrink-0 rounded-full bg-primary-600" />}
    </Link>
  );
}
