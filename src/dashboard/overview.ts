import type { Overview, OverviewActivity, PipelineStageType } from '../api/types';

/**
 * Rules for the Overview page: which of its three shapes a member gets, and
 * how its figures and events read. Plain functions, so the components hold
 * markup only.
 */

/**
 * What the page is about for this member:
 * `new-company` — nobody has created a job yet; `no-jobs` — there may be jobs,
 * but this member works on none and may see no others; `figures` — the page.
 *
 * <p>The two empty shapes are told apart because zeros would mean different
 * things: the first is the company's true state, the second only looks it.</p>
 */
export function overviewKind({ scope, jobs }: Pick<Overview, 'scope' | 'jobs'>): 'new-company' | 'no-jobs' | 'figures' {
  if (jobs.total > 0) return 'figures';
  if (scope.allJobs) return 'new-company';
  return scope.allApplicants ? 'figures' : 'no-jobs';
}

/** Each kind of stage in the words of the funnel, not of one job's own stage names. */
export const OVERVIEW_STAGE_LABEL: Record<PipelineStageType, string> = {
  POST_APPLICATION: 'Applied',
  SCREENING: 'Screening',
  INTERVIEW: 'Interview',
  ONBOARD: 'Hired',
};

/** A stage's bar: its length against the fullest stage, and its share of everyone counted. */
export function stageBars(stages: Overview['stages']) {
  const most = Math.max(0, ...stages.map((stage) => stage.count));
  const total = stages.reduce((sum, stage) => sum + stage.count, 0);
  return stages.map((stage) => ({
    ...stage,
    label: OVERVIEW_STAGE_LABEL[stage.type],
    width: most === 0 ? 0 : (stage.count / most) * 100,
    share: total === 0 ? 0 : Math.round((stage.count / total) * 100),
  }));
}

/** "1 rejected and 2 withdrawn applicants are not counted." — or null when there are none. */
export function notCountedSentence({ rejected, withdrawn }: Pick<Overview['applicants'], 'rejected' | 'withdrawn'>): string | null {
  const parts = [rejected ? `${rejected} rejected` : null, withdrawn ? `${withdrawn} withdrawn` : null].filter(Boolean);
  if (parts.length === 0) return null;
  const one = rejected + withdrawn === 1;
  return `${parts.join(' and ')} ${one ? 'applicant is' : 'applicants are'} not counted.`;
}

/** A column of the hires chart: the month's names, its count, and its height against the busiest month. */
export function hireMonths(months: Overview['hires']['months']) {
  const most = Math.max(0, ...months.map(({ count }) => count));
  return months.map(({ month, count }) => {
    const [year, number] = month.split('-').map(Number);
    const first = new Date(year, number - 1, 1);
    return {
      month,
      count,
      short: first.toLocaleDateString(undefined, { month: 'short' }),
      long: first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
      height: most === 0 ? 0 : (count / most) * 100,
    };
  });
}

/** How many hires the chart shows, which are also the ones behind the average time to hire. */
export function hiresShown({ months }: Pick<Overview['hires'], 'months'>): number {
  return months.reduce((sum, { count }) => sum + count, 0);
}

export const countOfHires = (count: number): string => `${count.toLocaleString()} ${count === 1 ? 'hire' : 'hires'}`;

export const countOfDays = (days: number): string => `${days.toLocaleString()} ${days === 1 ? 'day' : 'days'}`;

/** "Hired 23 days after applying". */
export function timeToHireText(days: number): string {
  return days === 0 ? 'Hired the day they applied' : `Hired ${countOfDays(days)} after applying`;
}

const STATUS_WORDS: Record<string, string> = {
  IN_REVIEW: 'was marked as in review',
  SHORTLISTED: 'was shortlisted',
  REJECTED: 'was rejected',
};

/** What happened, to be read after the applicant's name: "was moved to Technical interview by Kasun Perera". */
export function activityText(
  event: Pick<OverviewActivity, 'type' | 'toStage' | 'toStatus' | 'actorName' | 'origin'>,
): string {
  const to = event.toStage;
  const what = {
    SUBMITTED: 'applied',
    AI_SCREENED: 'was scored by the AI',
    SCREENING_FAILED: "couldn't be scored",
    SCREENING_SKIPPED: 'was sent to manual review',
    ADVANCED: to ? `was sent to ${to}` : 'was advanced',
    SHORTLISTED: to ? `was shortlisted for ${to}` : 'was shortlisted',
    STAGE_CHANGED: to ? `was moved to ${to}` : 'was moved to another stage',
    STATUS_CHANGED: STATUS_WORDS[event.toStatus ?? ''] ?? 'had their status changed',
    REJECTED: 'was rejected',
    HIRED: 'was hired',
    WITHDRAWN: 'withdrew their application',
    DECISION_OVERRIDDEN: 'had their decision overridden',
    INTERVIEW_RESULT:
      event.toStatus === 'REJECTED'
        ? 'was rejected after their interview'
        : to
          ? `received an interview result for ${to}`
          : 'got an interview result',
  }[event.type];
  return event.origin === 'MANUAL' ? `${what} by ${event.actorName ?? 'a former member'}` : what;
}
