import { Tooltip } from 'antd';
import type { OverviewHires } from '../../api/types';
import { countOfDays, countOfHires, hireMonths, hiresShown } from '../../dashboard/overview';

/**
 * How hiring has gone: the average time to hire, then the hires of each of
 * the last six months as columns.
 *
 * <p>The average covers exactly the hires drawn below it and says how many
 * that is, so an average of one never passes for a trend. Every column carries
 * its number, which leaves no need for a scale; to a screen reader each is one
 * line of text.</p>
 */
export function HiresChart({ hires }: Readonly<{ hires: OverviewHires }>) {
  const shown = hiresShown(hires);
  const average = hires.averageDaysToHire;
  return (
    <div className="flex h-full flex-col gap-6">
      <div>
        <p className="m-0 text-small text-slate-500">Average time to hire</p>
        <p className="m-0 mt-0.5 flex flex-wrap items-baseline gap-x-2">
          <span className="text-heading font-semibold text-slate-900">
            {average === null ? 'Not known yet' : countOfDays(average)}
          </span>
          <span className="text-small text-slate-500">
            {average === null ? 'Nobody was hired in these six months' : `from application, over ${countOfHires(shown)}`}
          </span>
        </p>
      </div>

      <ol aria-label="Hires per month" className="m-0 flex list-none p-0">
        {hireMonths(hires.months).map(({ month, count, short, long, height }) => (
          <li key={month} className="min-w-0 flex-1">
            <span className="sr-only">
              {long}: {countOfHires(count)}
            </span>
            <Tooltip title={`${long}: ${countOfHires(count)}`}>
              <div aria-hidden className="group pt-1 text-center hover:bg-slate-50">
                <div className="flex h-32 flex-col items-center justify-end border-0 border-b border-solid border-slate-200">
                  <span
                    className={`mb-1 text-small tabular-nums ${count > 0 ? 'font-semibold text-slate-900' : 'text-slate-500'}`}
                  >
                    {count.toLocaleString()}
                  </span>
                  {count > 0 && (
                    <div
                      className="w-6 max-w-full rounded-t-sm bg-primary-600 group-hover:bg-primary-700"
                      // The number above needs its own room, so the tallest column stops short of the top.
                      style={{ height: `${height * 0.8}%` }}
                    />
                  )}
                </div>
                <span className="mt-1.5 block truncate text-caption text-slate-600">{short}</span>
              </div>
            </Tooltip>
          </li>
        ))}
      </ol>
    </div>
  );
}
