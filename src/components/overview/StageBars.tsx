import { TeamOutlined } from '@ant-design/icons';
import type { Overview } from '../../api/types';
import { notCountedSentence, stageBars } from '../../dashboard/overview';
import { EmptyState } from '../dashboard/EmptyState';

/**
 * Where everyone in the open jobs is now, one bar per kind of stage; the last
 * is the people hired.
 *
 * <p>One accent for every bar: the stage is named beside it, so colour would
 * only repeat that, and one hue lets the eye compare lengths. The count and
 * share are written out, so the bars are decoration to a screen reader. The
 * share is of everyone counted here, not a conversion rate: nobody's path
 * through the stages is implied.</p>
 */
export function StageBars({ stages, applicants }: Readonly<Pick<Overview, 'stages' | 'applicants'>>) {
  const notCounted = notCountedSentence(applicants);
  if (applicants.active + applicants.hired === 0) {
    return (
      <EmptyState
        icon={TeamOutlined}
        title="No active applicants"
        description={notCounted ?? 'When people apply to an open job, you see here how far they have got.'}
      />
    );
  }
  return (
    <>
      <ul className="m-0 flex list-none flex-col gap-5 p-0">
        {stageBars(stages).map(({ type, label, count, width, share }) => (
          <li key={type}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-medium text-slate-800">{label}</span>
              <span className="tabular-nums">
                <span className="font-semibold text-slate-900">{count.toLocaleString()}</span>
                <span className="text-small text-slate-500"> · {share}%</span>
              </span>
            </div>
            <div aria-hidden className="mt-1.5 h-2.5 overflow-hidden rounded-sm bg-slate-100">
              {count > 0 && <div className="h-full rounded-r-sm bg-primary-600" style={{ width: `${width}%` }} />}
            </div>
          </li>
        ))}
      </ul>
      {notCounted && <p className="m-0 mt-5 text-small text-slate-500">{notCounted}</p>}
    </>
  );
}
