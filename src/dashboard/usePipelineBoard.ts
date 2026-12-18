import { useCallback, useEffect, useRef, useState } from 'react';
import { applicantsApi } from '../api/applicants';
import { pipelineBoardApi } from '../api/pipelineBoard';
import type { PipelineBoard } from '../api/types';
import { describeBoardError, markScorecardDefined } from './pipelineBoard';

/** How often the cheap summary is checked while the board is on screen. */
export const BOARD_POLL_INTERVAL_MS = 30_000;

export type PipelineBoardState =
  | { status: 'loading' }
  | { status: 'error'; message: string; noAccess: boolean }
  | { status: 'ready'; board: PipelineBoard };

/**
 * A vacancy's pipeline board, kept current while it is on screen. Read-only:
 * the server moves candidates (screening places them; a manual-review decision
 * is taken in Applicants), and the board follows.
 *
 * <p>Loads everyone, rejected and withdrawn included, since each stage lists
 * the candidates who stopped there. Polls the applicants summary — every
 * {@link BOARD_POLL_INTERVAL_MS} while the tab is visible, and at once when it
 * comes back — and reloads the board quietly only when the server says
 * something changed.</p>
 */
export function usePipelineBoard(jobId: string) {
  const [state, setState] = useState<PipelineBoardState>({ status: 'loading' });
  const [reload, setReload] = useState(0);
  const shownAt = useRef<string | null | undefined>(undefined);
  const busy = useRef(false);

  // A different job starts over with a skeleton, never the last job's cards.
  const [loadedFor, setLoadedFor] = useState(jobId);
  if (loadedFor !== jobId) {
    setLoadedFor(jobId);
    setState({ status: 'loading' });
  }

  useEffect(() => {
    const controller = new AbortController();
    busy.current = true;
    pipelineBoardApi
      .board(jobId, { includeInactive: true }, controller.signal)
      .then((board) => {
        shownAt.current = board.lastChangedAt;
        setState({ status: 'ready', board });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        const plan = describeBoardError(err);
        setState((current) =>
          // A failed background reload keeps the board on screen, unless the failure is final.
          current.status === 'ready' && !plan.noAccess
            ? current
            : { status: 'error', message: plan.message, noAccess: plan.noAccess },
        );
      })
      .finally(() => {
        busy.current = false;
      });
    return () => controller.abort();
  }, [jobId, reload]);

  useEffect(() => {
    let cancelled = false;
    const check = () => {
      if (document.visibilityState !== 'visible' || busy.current || shownAt.current === undefined) return;
      busy.current = true;
      applicantsApi
        .summary(jobId)
        .then((latest) => {
          if (cancelled) return;
          if (latest.lastChangedAt !== shownAt.current) setReload((n) => n + 1);
        })
        .catch(() => {
          // A missed check is not an error: the next tick tries again.
        })
        .finally(() => {
          busy.current = false;
        });
    };
    const timer = window.setInterval(check, BOARD_POLL_INTERVAL_MS);
    document.addEventListener('visibilitychange', check);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [jobId]);

  /** After a scorecard is saved: the round's "No scorecard" chip goes. */
  const scorecardSaved = useCallback((stageId: string) => {
    setState((current) =>
      current.status === 'ready' ? { status: 'ready', board: markScorecardDefined(current.board, stageId) } : current,
    );
  }, []);

  /** Reloads quietly, keeping the board on screen. */
  const refresh = useCallback(() => setReload((n) => n + 1), []);

  /** After an error: start over with a skeleton. */
  const retry = useCallback(() => {
    setState({ status: 'loading' });
    setReload((n) => n + 1);
  }, []);

  return { state, scorecardSaved, refresh, retry };
}
