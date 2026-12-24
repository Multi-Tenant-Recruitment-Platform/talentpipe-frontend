import { useState } from 'react';
import type { BoardCard, PipelineBoard } from '../api/types';
import type { MoveResult } from './usePipelineBoard';

/** A move an interview round refused because it has no scorecard yet. */
export interface BlockedMove {
  card: BoardCard;
  stageId: string;
  stageName: string;
}

export type Notice = { tone: 'success' | 'warning' | 'error'; text: string };

/**
 * What a recruiter does on the pipeline, whichever view they do it in: move a
 * candidate, and define an interview round's scorecard — including the one a
 * refused move asked for, after which the move can be made again in one step.
 *
 * <p>The board and a stage's list share it, so a move reads the same in both
 * and one notice above the view says what happened. The board's data, the
 * instant move and its rollback stay in {@link usePipelineBoard}.</p>
 */
export function usePipelineActions({
  board,
  move,
  scorecardSaved,
}: {
  board: PipelineBoard | null;
  move: (card: BoardCard, toStageId: string) => Promise<MoveResult>;
  scorecardSaved: (stageId: string) => void;
}) {
  // What the last action did, in words. One at a time: a new action replaces it.
  const [notice, setNotice] = useState<Notice | null>(null);
  const [blocked, setBlocked] = useState<BlockedMove | null>(null);
  const [retryable, setRetryable] = useState<BlockedMove | null>(null);
  const [editing, setEditing] = useState<{ stageId: string; stageName: string } | null>(null);

  const stageName = (stageId: string) => board?.stages.find((stage) => stage.id === stageId)?.name ?? 'that stage';

  function clear() {
    setNotice(null);
    setBlocked(null);
    setRetryable(null);
  }

  /** Says a candidate can't enter a round until its scorecard is defined. */
  function block(card: BoardCard, stageId: string) {
    clear();
    setBlocked({ card, stageId, stageName: stageName(stageId) });
  }

  async function moveCard(card: BoardCard, toStageId: string) {
    if (card.stageId === toStageId) return;
    clear();
    const result = await move(card, toStageId);
    if (result.ok) {
      setNotice({ tone: 'success', text: `Moved ${card.candidateName} to ${stageName(toStageId)}.` });
    } else if (result.kind === 'scorecard') {
      block(card, result.stageId ?? toStageId);
    } else {
      setNotice({ tone: result.kind === 'stale' ? 'warning' : 'error', text: result.message });
    }
  }

  function defineScorecard(stageId: string) {
    setNotice(null);
    setEditing({ stageId, stageName: stageName(stageId) });
  }

  /** The warning goes, and a move this scorecard was holding up can be made again. */
  function onScorecardSaved(stageId: string) {
    scorecardSaved(stageId);
    setEditing(null);
    if (blocked?.stageId === stageId) {
      setRetryable(blocked);
      setBlocked(null);
    } else {
      setNotice({ tone: 'success', text: `Scorecard saved for ${stageName(stageId)}.` });
    }
  }

  /** Makes the refused move again, with the card as the board has it now: a reload may have brought a newer one. */
  function retryMove() {
    if (!retryable) return;
    const { card, stageId } = retryable;
    void moveCard(board?.cards.find((c) => c.applicationId === card.applicationId) ?? card, stageId);
  }

  return {
    notice,
    dismissNotice: () => setNotice(null),
    blocked,
    block,
    dismissBlocked: () => setBlocked(null),
    retryable,
    retryMove,
    dismissRetry: () => setRetryable(null),
    editing,
    defineScorecard,
    closeScorecard: () => setEditing(null),
    onScorecardSaved,
    moveCard,
  };
}

export type PipelineActions = ReturnType<typeof usePipelineActions>;
