import { HistoryOutlined } from '@ant-design/icons';
import type { OverviewActivity } from '../../api/types';
import { activityText } from '../../dashboard/overview';
import { formatDate, formatRelativeTime } from '../../utils/format';
import { EmptyState } from '../dashboard/EmptyState';
import { PersonLine, PersonList } from './PersonLine';

/** What happened to applicants lately, newest first, each line a sentence. */
export function ActivityList({ activity }: Readonly<{ activity: OverviewActivity[] }>) {
  if (activity.length === 0) {
    return (
      <EmptyState
        icon={HistoryOutlined}
        title="No activity yet"
        description="New applications and your team's decisions appear here as they happen."
      />
    );
  }
  return (
    <PersonList>
      {activity.map((event) => (
        <PersonLine
          key={event.id}
          person={event.person}
          after={` ${activityText(event)}`}
          detail={event.person.jobTitle}
          aside={
            <time dateTime={event.at} title={formatDate(event.at)} className="text-small text-slate-500">
              {formatRelativeTime(event.at)}
            </time>
          }
        />
      ))}
    </PersonList>
  );
}
