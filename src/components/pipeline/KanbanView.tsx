import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { Switch } from 'antd';
import { useMemo, useState } from 'react';
import type { BoardCard, PipelineBoard } from '../../api/types';
import { boardSummary, cardsByStage, inactiveCards } from '../../dashboard/pipelineBoard';
import { BoardColumn, InactiveColumn } from './BoardColumn';
import { CandidateCard, CandidateCardOverlay } from './CandidateCard';

/**
 * The pipeline as a Kanban board: one column per stage, one card per active
 * candidate.
 *
 * <p>Someone who may move candidates drags a card by its grip to another
 * column (Space picks it up from the keyboard, the arrows carry it, Space
 * drops it), or uses the card's "Move to" menu. Polling holds off while a card
 * is carried, so the board never jumps under the recruiter's hand.</p>
 */
export function KanbanView({
  board,
  canMove,
  pending,
  showInactive,
  onShowInactiveChange,
  onMove,
  onHistory,
  onOpen,
  onDragging,
  canSchedule = false,
  onSchedule,
}: Readonly<{
  board: PipelineBoard;
  canMove: boolean;
  pending: ReadonlySet<string>;
  /** Whether the rejected and withdrawn have a column of their own at the end. */
  showInactive: boolean;
  onShowInactiveChange: (value: boolean) => void;
  onMove: (card: BoardCard, toStageId: string) => void;
  onHistory: (card: BoardCard) => void;
  onOpen: (card: BoardCard) => void;
  /** A card was picked up (true) or put down (false). */
  onDragging: (dragging: boolean) => void;
  canSchedule?: boolean;
  onSchedule?: (card: BoardCard) => void;
}>) {
  const [active, setActive] = useState<BoardCard | null>(null);
  const sensors = useSensors(
    // A few pixels before a drag starts, so a click on the card still opens it.
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  );
  const columns = useMemo(() => cardsByStage(board), [board]);
  const stageName = (stageId: string) => board.stages.find((stage) => stage.id === stageId)?.name ?? 'that stage';
  const summary = boardSummary(board);
  const inactive = inactiveCards(board);

  function onDragStart(event: DragStartEvent) {
    onDragging(true);
    setActive((event.active.data.current as { card?: BoardCard } | undefined)?.card ?? null);
  }

  function onDragEnd(event: DragEndEvent) {
    onDragging(false);
    setActive(null);
    const card = (event.active.data.current as { card?: BoardCard } | undefined)?.card;
    const overId = event.over?.id;
    if (card && typeof overId === 'string' && overId !== card.stageId) onMove(card, overId);
  }

  function onDragCancel() {
    onDragging(false);
    setActive(null);
  }

  /** Read aloud while a card is carried from the keyboard, in the board's own words. */
  const announcements: Announcements = {
    onDragStart: ({ active: dragged }) =>
      `Picked up ${(dragged.data.current as { card?: BoardCard } | undefined)?.card?.candidateName ?? 'candidate'}.`,
    onDragOver: ({ over }) => (over ? `Over ${stageName(String(over.id))}.` : 'Not over a stage.'),
    onDragEnd: ({ over }) => (over ? `Dropped on ${stageName(String(over.id))}.` : 'Dropped. Not moved.'),
    onDragCancel: () => 'Move cancelled. The candidate stays where they were.',
  };

  const renderCard = (card: BoardCard) => (
    <CandidateCard
      key={card.applicationId}
      card={card}
      stages={board.stages}
      thresholds={board.thresholds}
      canMove={canMove}
      pending={pending.has(card.applicationId)}
      onMove={onMove}
      onHistory={onHistory}
      onOpen={onOpen}
      canSchedule={canSchedule}
      onSchedule={onSchedule}
    />
  );

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="m-0 text-small text-slate-600" data-testid="board-summary">
          <strong className="font-semibold tabular-nums text-slate-900">{summary.active}</strong> active
          <span aria-hidden> · </span>
          <strong className="font-semibold tabular-nums text-slate-900">{summary.interviewing}</strong> in interview
          <span aria-hidden> · </span>
          <strong className="font-semibold tabular-nums text-slate-900">{summary.onboarded}</strong> onboarding
        </p>
        <label className="inline-flex cursor-pointer items-center gap-2 text-small text-slate-700">
          <Switch size="small" checked={showInactive} onChange={onShowInactiveChange} />
          Show rejected &amp; withdrawn ({board.inactiveCount})
        </label>
      </div>

      <DndContext
        sensors={sensors}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onDragCancel={onDragCancel}
        accessibility={{
          announcements,
          screenReaderInstructions: {
            draggable:
              'To move a candidate, press Space to pick them up, use the arrow keys to choose a stage, and press Space again to drop. Press Escape to cancel. Or use the Move to menu.',
          },
        }}
      >
        <div
          role="region"
          aria-label="Pipeline board"
          tabIndex={0}
          className="-mx-1 flex snap-x gap-4 overflow-x-auto px-1 pb-3"
        >
          {board.stages.map((stage) => {
            const cards = columns.get(stage.id) ?? [];
            return (
              <BoardColumn
                key={stage.id}
                stage={stage}
                stages={board.stages}
                dragging={active !== null}
                empty={cards.length === 0}
              >
                {cards.map(renderCard)}
              </BoardColumn>
            );
          })}
          {showInactive && <InactiveColumn count={board.inactiveCount}>{inactive.map(renderCard)}</InactiveColumn>}
        </div>

        <DragOverlay dropAnimation={null}>
          {active ? <CandidateCardOverlay card={active} thresholds={board.thresholds} /> : null}
        </DragOverlay>
      </DndContext>
    </div>
  );
}
