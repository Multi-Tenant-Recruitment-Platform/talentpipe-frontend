import { useState } from 'react';
import type { BoardCard, PipelineBoard } from '../api/types';
import { hireChange, type HireChange } from './pipelineBoard';
import type { MoveResult } from './usePipelineBoard';

/** A move an interview round refused because it has no scorecard yet. */
export interface BlockedMove {
  card: BoardCard;
  stageId: string;
  stageName: string;
}

/** A move that makes or undoes a hire, waiting for the recruiter to confirm it. */
export interface HireConfirmation {
  card: BoardCard;
  stageId: string;
  stageName: string;
  change: HireChange;
}

export type Notice = { tone: 'success' | 'warning' | 'error'; text: string };

function movedText(name: string, stage: string, change: HireChange | null): string {
  if (change === 'hire') return `${name} is marked as hired.`;
  if (change === 'undo') return `${name} is no longer hired and is back in ${stage}.`;
  return `Moved ${name} to ${stage}.`;
}

/**
 * What a recruiter does on the pipeline, whichever view they do it in: move a
 * candidate, and define an interview round's scorecard — including the one a
 * refused move asked for, after which the move can be made again in one step.
 *
 * <p>A move that marks someone hired, or undoes it, waits in `confirming`
 * first: the candidate sees it, so it is never one slip of a drag away. The
 * card stays where it is until the recruiter confirms.</p>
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
  move: (card: BoardCard, toStageId: string, options?: { undoHire?: boolean }) => Promise<MoveResult>;
  scorecardSaved: (stageId: string) => void;
}) {
  // What the last action did, in words. One at a time: a new action replaces it.
  const [notice, setNotice] = useState<Notice | null>(null);
  const [blocked, setBlocked] = useState<BlockedMove | null>(null);
  const [retryable, setRetryable] = useState<BlockedMove | null>(null);
  const [confirming, setConfirming] = useState<HireConfirmation | null>(null);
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

  /** Moves the candidate, or asks first when the move makes or undoes a hire. */
  async function moveCard(card: BoardCard, toStageId: string) {
    if (card.stageId === toStageId) return;
    clear();
    const change = hireChange(card, toStageId, board?.stages ?? []);
    if (change) {
      setConfirming({ card, stageId: toStageId, stageName: stageName(toStageId), change });
      return;
    }
    await send(card, toStageId, null);
  }

  /**
   * Makes the confirmed move with the card the recruiter was asked about: if
   * someone changed it meanwhile, the server refuses rather than hiring on
   * what is no longer true.
   */
  async function confirmHireChange() {
    if (!confirming) return;
    const { card, stageId, change } = confirming;
    setConfirming(null);
    await send(card, stageId, change);
  }

  async function send(card: BoardCard, toStageId: string, change: HireChange | null) {
    const result = await move(card, toStageId, change === 'undo' ? { undoHire: true } : {});
    if (result.ok) {
      // Blind mode hides the name again once the hire is undone, so the message must not keep it.
      const name = change === 'undo' && board?.blind ? 'The candidate' : card.candidateName;
      setNotice({ tone: 'success', text: movedText(name, stageName(toStageId), change) });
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
    confirming,
    confirmHireChange,
    cancelHireChange: () => setConfirming(null),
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
