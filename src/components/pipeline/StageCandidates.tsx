import { CalendarOutlined, ClockCircleOutlined, EyeOutlined } from '@ant-design/icons';
import { Spin, Table, Tooltip } from 'antd';
import type { ColumnsType, SorterResult } from 'antd/es/table/interface';
import type { HTMLAttributes, ReactNode } from 'react';
import type { ApplicantThresholds, BoardCard, BoardColumn } from '../../api/types';
import {
  daysInStage,
  formatDaysInStage,
  isInactive,
  STALE_DAYS,
  type StageSort,
} from '../../dashboard/pipelineBoard';
import { formatDate, formatRelativeTime } from '../../utils/format';
import { ReviewStatusTag, ScoreBadge } from '../applicants/ApplicantsTable';
import { Avatar } from '../dashboard/Avatar';
import { Button } from '../ui/Button';
import { MoveMenu } from './MoveMenu';
import { StageHistoryButton } from './StageHistoryButton';

/** Above this many candidates, the table pages. */
const PAGE_SIZE = 25;

/** A value the server hasn't sent yet: a quiet dash on screen, words for a screen reader. */
function NotAvailable() {
  return (
    <span className="text-slate-400" title="Not available yet">
      <span aria-hidden>—</span>
      <span className="sr-only">Not available</span>
    </span>
  );
}

/** How closely the CV matches the job description in meaning: the figure, with a slim bar where there is room. */
export function MatchValue({ card, bar = true }: Readonly<{ card: BoardCard; bar?: boolean }>) {
  const match = card.semanticMatch ?? null;
  if (match === null) return <NotAvailable />;
  const value = Math.max(0, Math.min(100, Math.round(match)));
  return (
    <span className="inline-flex items-center gap-2">
      <span className="w-9 text-small font-semibold tabular-nums text-slate-800">{value}%</span>
      {bar && (
        <span aria-hidden className="h-1.5 w-12 overflow-hidden rounded-pill bg-slate-100">
          <span className="block h-full rounded-pill bg-primary-500" style={{ width: `${value}%` }} />
        </span>
      )}
    </span>
  );
}

/** Days in the current stage; flagged once it reaches {@link STALE_DAYS}. */
export function DaysValue({ card, now }: Readonly<{ card: BoardCard; now: number }>) {
  const days = daysInStage(card, now);
  if (days === null) return <NotAvailable />;
  const text = formatDaysInStage(days);
  const entered = card.stageEnteredAt ? `In this stage since ${formatDate(card.stageEnteredAt)}` : undefined;
  if (days < STALE_DAYS) {
    return (
      <span className="whitespace-nowrap text-small tabular-nums text-slate-600" title={entered}>
        {text}
      </span>
    );
  }
  return (
    <Tooltip title={`Waiting ${STALE_DAYS}+ days in this stage. ${entered ?? ''}`.trim()}>
      <span
        className="inline-flex items-center gap-1 whitespace-nowrap rounded-pill bg-warning-bg px-2 py-0.5 text-caption font-semibold tabular-nums text-warning-text"
        tabIndex={0}
      >
        <ClockCircleOutlined aria-hidden />
        {text}
        <span className="sr-only">, waiting a long time</span>
      </span>
    </Tooltip>
  );
}

/** What moving a candidate from a stage's list needs from the page. */
export interface MoveControls {
  stages: BoardColumn[];
  /** False hides every move control. */
  canMove: boolean;
  /** Candidates whose move is waiting for the server. */
  pending: ReadonlySet<string>;
  onMove: (card: BoardCard, toStageId: string) => void;
  /** Scheduling is a separate permission from moving; both are hidden without it. */
  canSchedule?: boolean;
  onSchedule?: (card: BoardCard) => void;
}

/** "Move to" for one candidate. Nothing for someone who may not move them, or a candidate out of the process. */
function MoveAction({ card, controls }: Readonly<{ card: BoardCard; controls: MoveControls }>) {
  if (!controls.canMove || isInactive(card) || !card.stageId) return null;
  const busy = controls.pending.has(card.applicationId);
  return (
    <span className="inline-flex items-center gap-2">
      {busy && <Spin size="small" aria-label="Moving" />}
      <MoveMenu
        look="button"
        stages={controls.stages}
        currentStageId={card.stageId}
        disabled={busy}
        ariaLabel={`Move ${card.candidateName} to another stage`}
        onSelect={(stageId) => controls.onMove(card, stageId)}
      />
    </span>
  );
}

/** Books an interview for a candidate already in an interview stage. */
function ScheduleAction({ card, controls }: Readonly<{ card: BoardCard; controls: MoveControls }>) {
  const inInterview = controls.stages.some(
    (stage) => stage.id === card.stageId && stage.type === 'INTERVIEW',
  );
  if (!controls.canSchedule || !controls.onSchedule || isInactive(card) || !inInterview) {
    return null;
  }
  return (
    <Tooltip title="Schedule interview">
      <Button
        size="sm"
        variant="ghost"
        icon={<CalendarOutlined aria-hidden />}
        aria-label={`Schedule interview for ${card.candidateName}`}
        onClick={() => controls.onSchedule?.(card)}
      >
        {null}
      </Button>
    </Tooltip>
  );
}

/** Opens the candidate's application, where a manual-review decision is taken. */
function ViewApplication({ card, onOpen }: Readonly<{ card: BoardCard; onOpen: (card: BoardCard) => void }>) {
  return (
    <Tooltip title="View application">
      <Button
        size="sm"
        variant="ghost"
        icon={<EyeOutlined aria-hidden />}
        aria-label={`View ${card.candidateName}'s application`}
        onClick={() => onOpen(card)}
      >
        {null}
      </Button>
    </Tooltip>
  );
}

/**
 * Who the candidate is: their initials and name — which opens their
 * application — over a second line the caller chooses.
 */
function CandidateIdentity({
  card,
  onOpen,
  focusable,
  children,
}: Readonly<{
  card: BoardCard;
  onOpen: (card: BoardCard) => void;
  /**
   * Whether the name is a stop for the keyboard. Not in the table, where each
   * row's View button is the way in (one stop a row, not two).
   */
  focusable: boolean;
  children: ReactNode;
}>) {
  return (
    <span className="flex min-w-0 items-center gap-3">
      <Avatar firstName={card.candidateName} size="md" />
      <span className="min-w-0">
        <button
          type="button"
          tabIndex={focusable ? undefined : -1}
          aria-label={focusable ? `Open ${card.candidateName}'s application` : undefined}
          onClick={() => onOpen(card)}
          className="block max-w-48 cursor-pointer truncate border-0 bg-transparent p-0 text-left font-semibold text-slate-900 hover:text-primary-700 hover:underline"
        >
          {card.candidateName}
        </button>
        <span className="mt-1 block">{children}</span>
      </span>
    </span>
  );
}

function Applied({ card }: Readonly<{ card: BoardCard }>) {
  return (
    <span className="text-caption text-slate-500">
      Applied{' '}
      <time dateTime={card.appliedAt} title={formatDate(card.appliedAt)}>
        {formatRelativeTime(card.appliedAt)}
      </time>
    </span>
  );
}

/** Which column header sorts by which order, and which way. */
const HEADER_SORT: Partial<Record<string, { sort: StageSort; order: 'ascend' | 'descend' }>> = {
  candidate: { sort: 'name', order: 'ascend' },
  score: { sort: 'score', order: 'descend' },
  match: { sort: 'match', order: 'descend' },
  days: { sort: 'days', order: 'descend' },
};

/**
 * A stage's candidates on a wide screen: one row each, with the figures a
 * recruiter compares — AI score, semantic match, days in the stage — and "Move
 * to" and View at the row's end. Headers sort the same way as the Sort menu (one order,
 * kept in the address).
 */
export function StageCandidatesTable({
  cards,
  thresholds,
  now,
  sort,
  onSortChange,
  empty,
  onOpen,
  onHistory,
  controls,
  label,
}: Readonly<{
  cards: BoardCard[];
  thresholds: ApplicantThresholds;
  now: number;
  sort: StageSort;
  onSortChange: (sort: StageSort) => void;
  empty: ReactNode;
  onOpen: (card: BoardCard) => void;
  onHistory: (card: BoardCard) => void;
  controls: MoveControls;
  /** Names the table for a screen reader, when a stage shows two. */
  label: string;
}>) {
  const sortable = (key: string) => {
    const header = HEADER_SORT[key];
    if (!header) return {};
    return {
      sorter: true,
      sortDirections: [header.order],
      sortOrder: sort === header.sort ? header.order : null,
    };
  };

  const columns: ColumnsType<BoardCard> = [
    {
      key: 'candidate',
      title: 'Candidate',
      ...sortable('candidate'),
      // The review status sits under the name, so the figures and actions fit beside it.
      render: (_, card) => (
        <CandidateIdentity card={card} onOpen={onOpen} focusable={false}>
          <ReviewStatusTag status={card.reviewStatus} />
        </CandidateIdentity>
      ),
    },
    {
      key: 'score',
      title: 'AI score',
      ...sortable('score'),
      render: (_, card) => <ScoreBadge row={card} thresholds={thresholds} />,
    },
    {
      key: 'match',
      title: <span title="Semantic match: how closely the CV matches the job description in meaning">Match</span>,
      ...sortable('match'),
      render: (_, card) => <MatchValue card={card} />,
    },
    {
      key: 'days',
      title: 'In stage',
      ...sortable('days'),
      render: (_, card) => <DaysValue card={card} now={now} />,
    },
    {
      key: 'actions',
      title: <span className="sr-only">Actions</span>,
      align: 'right',
      render: (_, card) => (
        <span className="inline-flex items-center justify-end gap-2">
          <ScheduleAction card={card} controls={controls} />
          <StageHistoryButton card={card} onHistory={onHistory} />
          <MoveAction card={card} controls={controls} />
          <ViewApplication card={card} onOpen={onOpen} />
        </span>
      ),
    },
  ];

  return (
    <Table<BoardCard>
      rowKey="applicationId"
      aria-label={label}
      size="middle"
      columns={columns}
      dataSource={cards}
      scroll={{ x: 'max-content' }}
      locale={{ emptyText: empty }}
      onRow={() => ({ 'data-testid': 'stage-row' }) as HTMLAttributes<HTMLTableRowElement>}
      onChange={(_pagination, _filters, sorter) => {
        const one = (Array.isArray(sorter) ? sorter[0] : sorter) as SorterResult<BoardCard> | undefined;
        const header = one?.order ? HEADER_SORT[String(one.columnKey)] : undefined;
        // Clicking the sorted header again turns it off: back to the default order.
        onSortChange(header?.sort ?? 'score');
      }}
      pagination={
        cards.length > PAGE_SIZE
          ? {
              pageSize: PAGE_SIZE,
              showSizeChanger: false,
              showTotal: (all, [from, to]) => `${from}–${to} of ${all}`,
            }
          : false
      }
    />
  );
}

/** The same candidates where a table won't fit: one card each, the figures in a row. The name opens the application. */
export function StageCandidateList({
  cards,
  thresholds,
  now,
  empty,
  onOpen,
  onHistory,
  controls,
  label,
}: Readonly<{
  cards: BoardCard[];
  thresholds: ApplicantThresholds;
  now: number;
  empty: ReactNode;
  onOpen: (card: BoardCard) => void;
  onHistory: (card: BoardCard) => void;
  controls: MoveControls;
  label: string;
}>) {
  if (cards.length === 0) return <>{empty}</>;
  return (
    <ul aria-label={label} className="m-0 flex list-none flex-col gap-3 p-0">
      {cards.map((card) => (
        <li
          key={card.applicationId}
          data-testid="stage-row"
          className="rounded-xl border border-solid border-slate-200 bg-surface p-4 shadow-xs"
        >
          <div className="flex items-start justify-between gap-3">
            <CandidateIdentity card={card} onOpen={onOpen} focusable>
              <ReviewStatusTag status={card.reviewStatus} />
            </CandidateIdentity>
          </div>
          <dl className="m-0 mt-3 grid grid-cols-3 gap-2 rounded-lg bg-canvas p-3">
            <div className="min-w-0">
              <dt className="text-caption text-slate-500">AI score</dt>
              <dd className="m-0 mt-1">
                <ScoreBadge row={card} thresholds={thresholds} />
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-caption text-slate-500">Match</dt>
              <dd className="m-0 mt-1">
                <MatchValue card={card} bar={false} />
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-caption text-slate-500">In stage</dt>
              <dd className="m-0 mt-1">
                <DaysValue card={card} now={now} />
              </dd>
            </div>
          </dl>
          <div className="mt-3 flex items-center justify-between gap-2">
            <Applied card={card} />
            <span className="inline-flex items-center gap-2">
              <ScheduleAction card={card} controls={controls} />
              <StageHistoryButton card={card} onHistory={onHistory} />
              <MoveAction card={card} controls={controls} />
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}
