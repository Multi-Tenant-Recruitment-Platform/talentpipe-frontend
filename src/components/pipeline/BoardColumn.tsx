import { useDroppable } from '@dnd-kit/core';
import type { ReactNode } from 'react';
import type { BoardColumn as BoardColumnData } from '../../api/types';
import { STAGE_TONE } from '../../dashboard/pipelineBoard';
import { ScorecardChip, StageTypeBadge } from './stageVisuals';

/**
 * One stage of the board: its name, what kind of stage it is, how many
 * candidates are on it, and the candidates themselves. It is a drop target
 * while a card is being dragged, and lights up when a card is over it.
 *
 * <p>An interview round with no scorecard yet says so in its header, before
 * anyone tries to move a candidate into it.</p>
 */
export function BoardColumn({
  stage,
  stages,
  dragging,
  children,
  empty,
}: Readonly<{
  stage: BoardColumnData;
  /** The whole pipeline, to number interview rounds. */
  stages: BoardColumnData[];
  /** A card is being dragged somewhere on the board. */
  dragging: boolean;
  children: ReactNode;
  empty: boolean;
}>) {
  const { setNodeRef, isOver } = useDroppable({ id: stage.id, data: { stage } });
  const headingId = `board-column-${stage.id}`;

  return (
    <section
      aria-labelledby={headingId}
      data-testid={`board-column-${stage.id}`}
      className="flex w-80 shrink-0 snap-start flex-col overflow-hidden rounded-xl border border-solid border-slate-200 bg-sunken"
    >
      {/* The stage's colour, as on its card in the overview. */}
      <span aria-hidden className={`h-1 shrink-0 ${STAGE_TONE[stage.type].accent}`} />
      <header className="sticky top-0 z-10 bg-sunken px-3 pt-3 pb-2">
        <div className="flex items-center justify-between gap-2">
          <h3 id={headingId} className="m-0 min-w-0 break-words text-body font-semibold text-slate-900">
            {stage.name}
          </h3>
          <span
            className="inline-flex min-w-6 justify-center rounded-pill bg-white px-2 py-0.5 text-caption font-semibold tabular-nums text-slate-700 shadow-xs"
            aria-label={`${stage.count} ${stage.count === 1 ? 'candidate' : 'candidates'}`}
          >
            {stage.count}
          </span>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <StageTypeBadge stage={stage} stages={stages} />
          <ScorecardChip stage={stage} />
        </div>
      </header>

      <div
        ref={setNodeRef}
        className={`mx-2 mb-2 flex max-h-[calc(100vh-280px)] min-h-40 flex-1 flex-col gap-3 overflow-y-auto rounded-lg p-1 transition-colors ${
          isOver ? 'bg-primary-50 outline-2 outline-offset-0 outline-primary-500 outline-dashed' : ''
        }`}
      >
        {children}
        {empty &&
          (dragging ? (
            <div className="flex flex-1 items-center justify-center rounded-lg border-2 border-dashed border-slate-300 p-4 text-caption text-slate-500">
              Drop here
            </div>
          ) : (
            <p className="m-0 px-2 py-6 text-center text-caption text-slate-500">No candidates</p>
          ))}
      </div>
    </section>
  );
}

/** The rejected and withdrawn candidates, shown on request: muted, and never a drop target. */
export function InactiveColumn({ count, children }: Readonly<{ count: number; children: ReactNode }>) {
  return (
    <section
      aria-labelledby="board-column-inactive"
      data-testid="board-column-inactive"
      className="flex w-80 shrink-0 snap-start flex-col rounded-xl border border-dashed border-slate-300 bg-canvas"
    >
      <header className="px-3 pt-3 pb-2">
        <div className="flex items-center justify-between gap-2">
          <h3 id="board-column-inactive" className="m-0 text-small font-semibold text-slate-600">
            Rejected &amp; withdrawn
          </h3>
          <span className="inline-flex min-w-6 justify-center rounded-pill bg-slate-100 px-2 py-0.5 text-caption font-semibold tabular-nums text-slate-600">
            {count}
          </span>
        </div>
        <p className="m-0 mt-1.5 text-caption text-slate-500">Out of the process. They can't be moved.</p>
      </header>
      <div className="mx-2 mb-2 flex max-h-[calc(100vh-280px)] min-h-40 flex-col gap-2 overflow-y-auto p-1">
        {children}
      </div>
    </section>
  );
}
