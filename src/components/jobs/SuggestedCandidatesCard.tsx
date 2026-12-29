import { ReloadOutlined, TeamOutlined } from '@ant-design/icons';
import { Card } from 'antd';
import type { JobVacancyResponse } from '../../api/types';
import { TONE_CLASS, matchBand, scoreTone } from '../../dashboard/applicants';
import { matchPercent } from '../../dashboard/suggestedCandidates';
import { useSuggestedCandidates } from '../../dashboard/useSuggestedCandidates';
import { space } from '../../theme/tokens';
import { EmptyState } from '../dashboard/EmptyState';
import { ErrorState, RowsSkeleton } from '../dashboard/ErrorState';
import { Button } from '../ui/Button';

/**
 * People in the talent pool whose CV is close to this vacancy and who have not
 * applied. Shown while the vacancy is live and Candidate matching is on.
 *
 * <p>The server sends a score and no name, contact detail or CV text, so the
 * rows are numbered and the card says why.</p>
 */
export function SuggestedCandidatesCard({ vacancy }: Readonly<{ vacancy: JobVacancyResponse }>) {
  const { state, refresh } = useSuggestedCandidates(vacancy.id, vacancy.version);
  // A vacancy older than pipelines has no thresholds of its own; the server's defaults apply.
  const thresholds = {
    auto: vacancy.autoThreshold ?? 80,
    manual: vacancy.manualThreshold ?? 70,
    fromPipeline: vacancy.autoThreshold !== null,
  };

  return (
    <Card styles={{ body: { padding: space[3] } }}>
      <section aria-labelledby="suggested-candidates-heading">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 id="suggested-candidates-heading" className="tp-legend m-0">
            Suggested candidates
          </h2>
          {state.status === 'ready' && (
            <Button
              variant="ghost"
              size="sm"
              icon={<ReloadOutlined aria-hidden />}
              aria-label="Refresh suggested candidates"
              onClick={refresh}
            >
              {null}
            </Button>
          )}
        </div>

        {state.status === 'loading' && <RowsSkeleton rows={3} label="Loading suggested candidates…" />}
        {state.status === 'error' && (
          <ErrorState title="We couldn't load suggestions" description={state.message} onRetry={refresh} />
        )}
        {state.status === 'ready' && state.suggestions.length === 0 && (
          <EmptyState
            icon={TeamOutlined}
            title="No suggestions yet"
            description="People who join the talent pool appear here once the AI has read their CV and this vacancy."
          />
        )}
        {state.status === 'ready' && state.suggestions.length > 0 && (
          <>
            <ol className="m-0 flex list-none flex-col p-0">
              {state.suggestions.map((match, index) => {
                const score = matchPercent(match.score);
                return (
                  <li
                    key={match.cvId}
                    className="flex items-center justify-between gap-3 border-0 border-t border-solid border-slate-100 py-2.5 first:border-t-0 first:pt-0"
                  >
                    <span className="min-w-0">
                      <span className="block font-medium text-slate-900">Candidate {index + 1}</span>
                      <span className="block text-caption text-slate-500">{matchBand(score, thresholds)}</span>
                    </span>
                    <span
                      className={`shrink-0 rounded-pill px-2.5 py-0.5 text-caption font-semibold tabular-nums ${TONE_CLASS[scoreTone(score, thresholds)]}`}
                    >
                      {score} / 100
                    </span>
                  </li>
                );
              })}
            </ol>
            <p className="m-0 mt-3 text-caption text-slate-500">
              From your talent pool, not yet applicants. Names and contact details stay private.
            </p>
          </>
        )}
      </section>
    </Card>
  );
}
