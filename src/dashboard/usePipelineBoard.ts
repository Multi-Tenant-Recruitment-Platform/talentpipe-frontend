import { useCallback, useEffect, useRef, useState } from 'react';
import { applicantsApi } from '../api/applicants';
import { pipelineBoardApi } from '../api/pipelineBoard';
import type { BoardCard, PipelineBoard } from '../api/types';
import {
  applyMove,
  confirmMove,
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
 * <p>Loads everyone, rejected and withdrawn included, since each stage lists
 * the candidates who stopped there. Polls the applicants summary — every
 * {@link BOARD_POLL_INTERVAL_MS} while the tab is visible, and at once when it
 * comes back — and reloads the board quietly only when the server says
 * something changed.</p>
 *
 * <p>{@link move} shows the card on its new stage at once, then asks the
 * server. If the server refuses, the card goes back to where it was. While a
 * card is being dragged or a move is waiting for the server, polling holds off
 * and a reload that lands is set aside and made again afterwards, so the board
 * never jumps under the recruiter's hand.</p>
 */
export function usePipelineBoard(jobId: string) {
  const [state, setState] = useState<PipelineBoardState>({ status: 'loading' });
  const [reload, setReload] = useState(0);
  const shownAt = useRef<string | null | undefined>(undefined);
  const busy = useRef(false);
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const dragging = useRef(false);
  const moving = useRef(0);
  const reloadDue = useRef(false);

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
        if (dragging.current || moving.current > 0) {
          reloadDue.current = true;
          return;
        }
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
      if (dragging.current || moving.current > 0) return;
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

  /** Makes the reload that was put off, once nothing is being dragged or moved. */
  const settle = useCallback(() => {
    if (!reloadDue.current || dragging.current || moving.current > 0) return;
    reloadDue.current = false;
    setReload((n) => n + 1);
  }, []);

  /** Holds reloads off while a card is being dragged. */
  const setDragging = useCallback(
    (value: boolean) => {
      dragging.current = value;
      settle();
    },
    [settle],
  );

  const move = useCallback(
    async (card: BoardCard, toStageId: string, options: { undoHire?: boolean } = {}): Promise<MoveResult> => {
      if (!card.stageId || card.stageId === toStageId) return { ok: true };
      const change = (next: (board: PipelineBoard) => PipelineBoard) =>
        setState((current) => (current.status === 'ready' ? { status: 'ready', board: next(current.board) } : current));

      moving.current += 1;
      setPending((current) => new Set(current).add(card.applicationId));
      change((board) => applyMove(board, card.applicationId, toStageId));
      try {
        const review = await pipelineBoardApi.move(card.applicationId, toStageId, card.version, options);
        change((board) => confirmMove(board, review));
        // The rest comes with a reload: when they entered the stage, or a name blind mode now shows.
        reloadDue.current = true;
        return { ok: true };
      } catch (err: unknown) {
        // Only this card goes back, exactly as it was, so another move made meanwhile stands.
        change((board) => replaceCard(board, card));
        const failure = describeMoveError(err);
        if (failure.kind === 'stale') reloadDue.current = true;
        return { ok: false, ...failure };
      } finally {
        moving.current -= 1;
        setPending((current) => {
          const next = new Set(current);
          next.delete(card.applicationId);
          return next;
        });
        settle();
      }
    },
    [settle],
  );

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

  return { state, pending, move, setDragging, scorecardSaved, refresh, retry };
}
