import { CheckCircleOutlined } from '@ant-design/icons';
import { Link } from 'react-router-dom';
import { needReview, vacancyApplicantsPath } from '../../dashboard/applicants';
import type { ApplicantVacanciesState } from '../../dashboard/useApplicantVacancies';
import { EmptyState } from '../dashboard/EmptyState';
import { ErrorState, RowsSkeleton } from '../dashboard/ErrorState';

/** How many jobs the card lists before pointing at the full page. */
const REVIEW_ROWS = 5;

/** The open jobs with applicants waiting for a decision, the longest queue first. */
export function ReviewList({ state, onRetry }: Readonly<{ state: ApplicantVacanciesState; onRetry: () => void }>) {
  if (state.status === 'loading') {
    return <RowsSkeleton rows={3} label="Loading jobs to review…" />;
  }
  if (state.status === 'error') {
    return <ErrorState title="We couldn't load the jobs to review" description={state.message} onRetry={onRetry} />;
  }
  const waiting = state.vacancies
    .filter((vacancy) => needReview(vacancy.counts) > 0)
    .sort((a, b) => needReview(b.counts) - needReview(a.counts))
    .slice(0, REVIEW_ROWS);
  if (waiting.length === 0) {
    return (
      <EmptyState
        icon={CheckCircleOutlined}
        title="Nobody is waiting"
        description="Jobs with applicants who need a decision appear here."
      />
    );
  }
  return (
    <ul className="m-0 list-none divide-y divide-slate-100 p-0">
      {waiting.map((vacancy) => (
        <li key={vacancy.id} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
          <div className="min-w-0">
            <Link
              to={vacancyApplicantsPath(vacancy.id, `?band=${vacancy.counts.pending > 0 ? 'pending' : 'manual'}`)}
              className="font-semibold"
            >
              {vacancy.title}
            </Link>
            <p className="m-0 mt-0.5 text-small text-slate-500">
              {vacancy.counts.all} {vacancy.counts.all === 1 ? 'applicant' : 'applicants'} in total
            </p>
          </div>
          <span className="shrink-0 rounded-pill bg-primary-50 px-2.5 py-0.5 text-caption font-semibold tabular-nums text-primary-700">
            {needReview(vacancy.counts)} to review
          </span>
        </li>
      ))}
    </ul>
  );
}
