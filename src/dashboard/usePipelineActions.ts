import { useCallback, useState } from 'react';
import type { BoardCard, PipelineBoard } from '../api/types';
import { firstInterviewStage, needsScorecard } from './pipelineBoard';
import type { MoveResult } from './usePipelineBoard';
import { useSendToInterview } from './useSendToInterview';

/**
 * What the recruiter was trying to do when an interview round turned out to
 * have no scorecard: move a candidate into it, or send one to interview.
 */
export interface Blocked {
  action: 'move' | 'send';
  stageId: string;
  stageName: string;
  card: BoardCard;
}

export type Notice = { tone: 'success' | 'warning' | 'error'; text: string };

/**
 * Everything a recruiter does to candidates on the pipeline, in whichever view
 * they do it: move one or several, send a manual-review applicant to
 * interview, and define the scorecard a refused move asked for — then try that
 * move again in one step.
 *
 * <p>The overview, the stage list and the Kanban board all share it, so a move
 * reads the same everywhere and one notice above the view says what happened.
 * The board's own data, optimistic moves and rollback stay in
 * {@link usePipelineBoard}.</p>
 */
export function usePipelineActions({
  board,
  move,
  scorecardSaved,
  refresh,
}: {
  board: PipelineBoard | null;
  move: (card: BoardCard, toStageId: string) => Promise<MoveResult>;
  scorecardSaved: (stageId: string) => void;
  refresh: () => void;
}) {
  const [blocked, setBlocked] = useState<Blocked | null>(null);
  const [retryable, setRetryable] = useState<Blocked | null>(null);
  const [editing, setEditing] = useState<{ stageId: string; stageName: string } | null>(null);
  // What the last action did, in words. One at a time: a new action replaces it.
  const [notice, setNotice] = useState<Notice | null>(null);

  const stageName = useCallback(
    (stageId: string | null | undefined) => board?.stages.find((stage) => stage.id === stageId)?.name ?? 'that stage',
    [board],
  );

  const clear = () => {
    setBlocked(null);
    setRetryable(null);
    setNotice(null);
  };

  const send = useSendToInterview({
    onSent: (_review, target) => {
      const round = board ? firstInterviewStage(board.stages) : null;
      setNotice({ tone: 'success', text: `${target.name} was sent to ${round?.name ?? 'the interview stage'}.` });
      refresh();
    },
    onStale: () => {
      setNotice({ tone: 'warning', text: 'Someone else updated this candidate. The latest board is showing.' });
      refresh();
    },
    onScorecardRequired: (details, target) => {
      const card = board?.cards.find((c) => c.applicationId === target.applicationId);
      const round = board ? firstInterviewStage(board.stages) : null;
      if (!card) return;
      setBlocked({
        action: 'send',
        stageId: details.stageId ?? round?.id ?? '',
        stageName: details.stageName ?? round?.name ?? 'The interview round',
        card,
      });
    },
  });

  async function moveOne(card: BoardCard, toStageId: string) {
    if (card.stageId === toStageId) return;
    const target = stageName(toStageId);
    clear();
    const result = await move(card, toStageId);
    if (result.ok) {
      setNotice({ tone: 'success', text: `Moved ${card.candidateName} to ${target}.` });
    } else if (result.kind === 'scorecard') {
      setBlocked({ action: 'move', stageId: result.stageId || toStageId, stageName: result.stageName || target, card });
    } else {
      setNotice({ tone: result.kind === 'stale' ? 'warning' : 'error', text: result.message });
    }
  }

  /**
   * Moves several candidates, one after another. Stops at a missing scorecard
   * (every later move would be refused the same way) and says how many made it.
   */
  async function moveMany(cards: BoardCard[], toStageId: string) {
    const target = stageName(toStageId);
    const movable = cards.filter((card) => card.stageId !== toStageId);
    if (movable.length === 0) return;
    if (movable.length === 1) {
      await moveOne(movable[0], toStageId);
      return;
    }
    clear();
    let moved = 0;
    let lastError: string | null = null;
    for (const card of movable) {
      const result = await move(card, toStageId);
      if (result.ok) {
        moved += 1;
        continue;
      }
      if (result.kind === 'scorecard') {
        setBlocked({ action: 'move', stageId: result.stageId || toStageId, stageName: result.stageName || target, card });
        if (moved > 0) setNotice({ tone: 'success', text: `Moved ${moved} of ${movable.length} candidates to ${target}.` });
        return;
      }
      lastError = result.message;
    }
    if (moved === movable.length) {
      setNotice({ tone: 'success', text: `Moved ${moved} candidates to ${target}.` });
    } else {
      setNotice({
        tone: moved > 0 ? 'warning' : 'error',
        text: `Moved ${moved} of ${movable.length} candidates to ${target}. ${lastError ?? ''}`.trim(),
      });
    }
  }

  /**
   * Asks to send a manual-review applicant to interview. When the first
   * interview round has no scorecard yet, says so at once — the server would
   * refuse — and offers to define one.
   */
  function requestSend(card: BoardCard) {
    clear();
    const round = board ? firstInterviewStage(board.stages) : null;
    if (!round) {
      setNotice({ tone: 'error', text: 'This pipeline has no interview stage to send candidates to.' });
      return;
    }
    if (needsScorecard(round)) {
      setBlocked({ action: 'send', stageId: round.id, stageName: round.name, card });
      return;
    }
    send.ask({ applicationId: card.applicationId, version: card.version, name: card.candidateName });
  }

  /** After a scorecard is saved: the warning goes, and a refused action can be tried again. */
  function onScorecardSaved(stageId: string) {
    scorecardSaved(stageId);
    if (blocked && blocked.stageId === stageId) setRetryable(blocked);
    setBlocked(null);
    setEditing(null);
  }

  /** Tries the refused action again, with the card as the board has it now (a reload may have brought a newer one). */
  function retry() {
    if (!retryable) return;
    const latest = board?.cards.find((c) => c.applicationId === retryable.card.applicationId) ?? retryable.card;
    setRetryable(null);
    if (retryable.action === 'send') requestSend(latest);
    else void moveOne(latest, retryable.stageId);
  }

  return {
    notice,
    dismissNotice: () => setNotice(null),
    blocked,
    dismissBlocked: () => setBlocked(null),
    retryable,
    dismissRetry: () => setRetryable(null),
    retry,
    editing,
    defineScorecard: (stage: { stageId: string; stageName: string }) => setEditing(stage),
    closeScorecard: () => setEditing(null),
    onScorecardSaved,
    move: moveOne,
    moveMany,
    requestSend,
    send,
  };
}

export type PipelineActions = ReturnType<typeof usePipelineActions>;
