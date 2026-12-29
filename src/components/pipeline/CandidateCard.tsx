import { CalendarOutlined, HolderOutlined } from '@ant-design/icons';
import { useDraggable } from '@dnd-kit/core';
import { Spin, Tooltip } from 'antd';
import type { ApplicantThresholds, BoardCard, BoardColumn } from '../../api/types';
import { isInactive } from '../../dashboard/pipelineBoard';
import { formatDate, formatRelativeTime } from '../../utils/format';
import { ReviewStatusTag, ScoreBadge } from '../applicants/ApplicantsTable';
import { Avatar } from '../dashboard/Avatar';
import { Button } from '../ui/Button';
import { MoveMenu } from './MoveMenu';
import { moveTriggerId } from './moveTrigger';
import { StageHistoryButton } from './StageHistoryButton';

/** The face of a card: shared by the card in its column and the copy that follows the pointer. */
function CardFace({
  card,
  thresholds,
  onOpen,
}: Readonly<{ card: BoardCard; thresholds: ApplicantThresholds; onOpen?: () => void }>) {
  const name = (
    <span className="block break-words text-body font-semibold leading-snug text-slate-900">{card.candidateName}</span>
  );
  return (
    <div className="flex min-w-0 items-start gap-3">
      <Avatar firstName={card.candidateName} size="md" />
      <div className="min-w-0 flex-1">
        {onOpen ? (
          <button
            type="button"
            onClick={onOpen}
            className="block w-full cursor-pointer border-0 bg-transparent p-0 text-left hover:underline focus-visible:underline"
            aria-label={`Open ${card.candidateName}'s application`}
          >
            {name}
          </button>
        ) : (
          name
        )}
        <p className="m-0 mt-0.5 text-caption text-slate-500">
          {card.hiredAt ? (
            <>
              Hired on <time dateTime={card.hiredAt}>{formatDate(card.hiredAt)}</time>
            </>
          ) : (
            <>
              Applied <time dateTime={card.appliedAt}>{formatRelativeTime(card.appliedAt)}</time>
            </>
          )}
        </p>
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <ScoreBadge row={card} thresholds={thresholds} />
          <ReviewStatusTag status={card.reviewStatus} />
        </div>
      </div>
    </div>
  );
}

const CARD_SHELL = 'rounded-lg border border-solid border-slate-200 bg-surface p-4 shadow-xs';

/**
 * One candidate on the board.
 *
 * <p>For someone who may move candidates it carries two ways to do it: a grip
 * handle to drag the card to another column (Space picks it up from the
 * keyboard, the arrow keys carry it, Space drops it), and a "Move to" menu
 * that lists every other stage — the plain keyboard way. Everyone else sees
 * the card without either. Rejected and withdrawn candidates are never
 * moved.</p>
 */
export function CandidateCard({
  card,
  stages,
  thresholds,
  canMove,
  pending,
  onMove,
  onHistory,
  onOpen,
  canSchedule = false,
  onSchedule,
}: Readonly<{
  card: BoardCard;
  stages: BoardColumn[];
  thresholds: ApplicantThresholds;
  canMove: boolean;
  /** The move is waiting for the server. */
  pending: boolean;
  onMove: (card: BoardCard, toStageId: string) => void;
  onHistory: (card: BoardCard) => void;
  onOpen: (card: BoardCard) => void;
  canSchedule?: boolean;
  onSchedule?: (card: BoardCard) => void;
}>) {
  const movable = canMove && !isInactive(card) && !!card.stageId;
  const schedulable =
    canSchedule &&
    !!onSchedule &&
    !isInactive(card) &&
    stages.some((stage) => stage.id === card.stageId && stage.type === 'INTERVIEW');
  // No transform on the card itself: the copy in the DragOverlay follows the
  // pointer, and the card stays dimmed in its column to show where it came from.
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({
    id: card.applicationId,
    data: { card },
    disabled: !movable || pending,
  });

  return (
    <div
      ref={setNodeRef}
      data-testid={`board-card-${card.applicationId}`}
      aria-busy={pending || undefined}
      className={`${CARD_SHELL} relative transition-opacity ${isDragging ? 'opacity-40' : ''} ${
        pending ? 'opacity-60' : ''
      } ${isInactive(card) ? 'opacity-70' : ''}`}
    >
      <div className="flex items-start gap-1">
        {movable && (
          <button
            type="button"
            ref={setActivatorNodeRef}
            {...attributes}
            {...listeners}
            aria-label={`Drag ${card.candidateName} to another stage`}
            className="-ml-1 mt-1.5 inline-flex size-6 shrink-0 cursor-grab touch-none items-center justify-center rounded-sm border-0 bg-transparent text-slate-400 hover:bg-slate-100 hover:text-slate-600 active:cursor-grabbing"
          >
            <HolderOutlined aria-hidden />
          </button>
        )}
        <div className="min-w-0 flex-1">
          <CardFace card={card} thresholds={thresholds} onOpen={() => onOpen(card)} />
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2 border-0 border-t border-solid border-slate-100 pt-2">
        <span className="inline-flex items-center gap-1">
          <StageHistoryButton card={card} onHistory={onHistory} />
          {schedulable && (
            <Tooltip title="Schedule interview">
              <Button
                size="sm"
                variant="ghost"
                icon={<CalendarOutlined aria-hidden />}
                aria-label={`Schedule interview for ${card.candidateName}`}
                onClick={() => onSchedule?.(card)}
              >
                {null}
              </Button>
            </Tooltip>
          )}
        </span>
        {movable && (
          <MoveMenu
            id={moveTriggerId(card.applicationId)}
            stages={stages}
            currentStageId={card.stageId}
            disabled={pending}
            ariaLabel={`Move ${card.candidateName} to another stage`}
            onSelect={(stageId) => onMove(card, stageId)}
          />
        )}
      </div>

      {pending && (
        <span className="absolute top-2 right-2">
          <Spin size="small" aria-label="Moving" />
        </span>
      )}
    </div>
  );
}

/** The copy of a card that follows the pointer while it is dragged. */
export function CandidateCardOverlay({
  card,
  thresholds,
}: Readonly<{ card: BoardCard; thresholds: ApplicantThresholds }>) {
  return (
    <div className={`${CARD_SHELL} w-72 rotate-2 cursor-grabbing shadow-lg`}>
      <CardFace card={card} thresholds={thresholds} />
    </div>
  );
}
