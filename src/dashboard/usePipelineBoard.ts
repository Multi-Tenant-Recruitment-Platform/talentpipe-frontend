import { useCallback, useEffect, useRef, useState } from 'react';
import { applicantsApi } from '../api/applicants';
import { pipelineBoardApi } from '../api/pipelineBoard';
import type { BoardCard, PipelineBoard } from '../api/types';
import {
  applyMove,
  describeBoardError,
  describeMoveError,
  markScorecardDefined,
  replaceCard,
  type MoveFailure,
} from './pipelineBoard';

/** How often the cheap summary is checked while the board is on screen. */
export const BOARD_POLL_INTERVAL_MS = 30_000;

export type PipelineBoardState =
  | { status: 'loading' }
  | { status: 'error'; message: string; noAccess: boolean }
  | { status: 'ready'; board: PipelineBoard };

export type MoveResult = { ok: true } | ({ ok: false } & MoveFailure);

/**
 * A vacancy's pipeline board, kept current while it is on screen.
 *
 * <p>Polls the applicants summary — every {@link BOARD_POLL_INTERVAL_MS} while
 * the tab is visible, and at once when it comes back — and reloads the board
 * quietly only when the server says something changed. Polling holds off while
 * a card is being dragged or a move is waiting for the server, so the board
 * never jumps under the recruiter's hand.</p>
 *
 * <p>{@link move} shows the card in its new column at once, then asks the
 * server. If the server refuses, the card goes back to the column it came
 * from; a stale board (409) is reloaded instead.</p>
 */
export function usePipelineBoard(jobId: string, includeInactive: boolean) {
  const [state, setState] = useState<PipelineBoardState>({ status: 'loading' });
  const [reload, setReload] = useState(0);
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const shownAt = useRef<string | null | undefined>(undefined);
  const busy = useRef(false);
  const paused = useRef(false);
  const moving = useRef(0);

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
      .board(jobId, { includeInactive }, controller.signal)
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
  }, [jobId, includeInactive, reload]);

  useEffect(() => {
    let cancelled = false;
    const check = () => {
      if (
        document.visibilityState !== 'visible' ||
        busy.current ||
        paused.current ||
        moving.current > 0 ||
        shownAt.current === undefined
      ) {
        return;
      }
      busy.current = true;
      applicantsApi
        .summary(jobId)
        .then((latest) => {
          if (cancelled || paused.current || moving.current > 0) return;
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

  /** Holds polling off while a card is being dragged. */
  const setPaused = useCallback((value: boolean) => {
    paused.current = value;
  }, []);

  const move = useCallback(async (card: BoardCard, toStageId: string): Promise<MoveResult> => {
    const fromStageId = card.stageId;
    if (!fromStageId || fromStageId === toStageId) return { ok: true };

    moving.current += 1;
    setPending((current) => new Set(current).add(card.applicationId));
    setState((current) =>
      current.status === 'ready' ? { status: 'ready', board: applyMove(current.board, card.applicationId, toStageId) } : current,
    );
    try {
      const next = await pipelineBoardApi.move(card.applicationId, toStageId, card.version);
      setState((current) =>
        current.status === 'ready' ? { status: 'ready', board: replaceCard(current.board, next) } : current,
      );
      return { ok: true };
    } catch (err: unknown) {
      // Back to where it was, exactly as it was (its time in that stage too):
      // only this card, so another move made meanwhile stands.
      setState((current) =>
        current.status === 'ready' ? { status: 'ready', board: replaceCard(current.board, card) } : current,
      );
      const failure = describeMoveError(err);
      if (failure.kind === 'stale') setReload((n) => n + 1);
      return { ok: false, ...failure };
    } finally {
      moving.current -= 1;
      setPending((current) => {
        const next = new Set(current);
        next.delete(card.applicationId);
        return next;
      });
    }
  }, []);

  /** After a scorecard is saved: the round's warning chip goes, and moves into it are allowed. */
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

  return { state, pending, move, scorecardSaved, setPaused, refresh, retry };
}
