import type { OverviewHire } from '../../api/types';
import { timeToHireText } from '../../dashboard/overview';
import { formatDate } from '../../utils/format';
import { PersonLine, PersonList } from './PersonLine';

/** The latest people hired, newest first: for which job, by whom, and how long it took. */
export function RecentHires({ hires }: Readonly<{ hires: OverviewHire[] }>) {
  return (
    <PersonList>
      {hires.map(({ person, hiredAt, hiredBy, daysToHire }) => (
        <PersonLine
          key={person.applicationId}
          person={person}
          after={hiredBy && ` was hired by ${hiredBy}`}
          detail={
            <>
              {person.jobTitle}
              <br />
              {timeToHireText(daysToHire)}
            </>
          }
          aside={
            <time dateTime={hiredAt} className="text-small text-slate-600">
              {formatDate(hiredAt)}
            </time>
          }
        />
      ))}
    </PersonList>
  );
}
