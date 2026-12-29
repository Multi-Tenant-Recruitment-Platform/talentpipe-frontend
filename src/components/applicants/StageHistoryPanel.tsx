import { HistoryOutlined } from '@ant-design/icons';
import { Skeleton } from 'antd';
import { useEffect, useState } from 'react';
import { applicantsApi } from '../../api/applicants';
import { apiErrorMessage } from '../../api/client';
import type { ApplicantHistoryEntry } from '../../api/types';
import { EmptyState } from '../dashboard/EmptyState';
import { ErrorState } from '../dashboard/ErrorState';
import { ApplicantHistory } from './ApplicantHistory';

type State =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; history: ApplicantHistoryEntry[] };

/**
 * One application's stage history (MRP-407): every move, screening and
 * decision in time order, showing whether the system, AI screening or a
 * recruiter caused it, who did it and when.
 *
 * <p>Used inside the review panel's History tab (with its already-loaded
 * history) and inside {@link StageHistoryDrawer} opened from a pipeline card,
 * where it loads the history itself and handles loading, errors and an empty
 * history.</p>
 */
export function StageHistoryPanel({
  applicationId,
  initialHistory,
  title = 'Stage history',
}: Readonly<{
  applicationId: string;
  /** History already in memory (the review payload); the panel loads its own when omitted. */
  initialHistory?: ApplicantHistoryEntry[];
  title?: string;
}>) {
  const needsFetch = initialHistory === undefined;
  const [state, setState] = useState<State>(
    needsFetch ? { status: 'loading' } : { status: 'ready', history: initialHistory },
  );
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!needsFetch) return undefined;
    const controller = new AbortController();
    setState({ status: 'loading' });
    applicantsApi
      .history(applicationId, controller.signal)
      .then((history) => {
        if (!controller.signal.aborted) setState({ status: 'ready', history });
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          setState({
            status: 'error',
            message: apiErrorMessage(err, "We couldn't load the stage history. Try again in a moment."),
          });
        }
      });
    return () => controller.abort();
  }, [applicationId, attempt, needsFetch]);

  const history = !needsFetch ? initialHistory : state.status === 'ready' ? state.history : null;

  return (
    <section aria-label={title} className="flex flex-col gap-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="m-0 text-body font-semibold text-slate-900">{title}</h2>
        {history && history.length > 0 && (
          <span className="text-caption tabular-nums text-slate-500">
            {history.length} {history.length === 1 ? 'entry' : 'entries'}
          </span>
        )}
      </div>

      {needsFetch && state.status === 'loading' && (
        <div aria-busy="true" className="flex flex-col gap-4">
          <Skeleton active avatar paragraph={{ rows: 1 }} />
          <Skeleton active avatar paragraph={{ rows: 1 }} />
          <Skeleton active avatar paragraph={{ rows: 1 }} />
          <span className="sr-only">Loading the stage history…</span>
        </div>
      )}

      {needsFetch && state.status === 'error' && (
        <ErrorState
          title="We couldn't load the stage history"
          description={state.message}
          onRetry={() => setAttempt((n) => n + 1)}
        />
      )}

      {history && history.length === 0 && (
        <EmptyState
          icon={HistoryOutlined}
          title="No history yet"
          description="Stage moves, screening and decisions will appear here as they happen."
        />
      )}

      {history && history.length > 0 && <ApplicantHistory history={history} />}
    </section>
  );
}
