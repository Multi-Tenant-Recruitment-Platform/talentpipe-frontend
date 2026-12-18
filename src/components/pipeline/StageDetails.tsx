import {
  ArrowLeftOutlined,
  ExportOutlined,
  FormOutlined,
  LeftOutlined,
  RightOutlined,
  SearchOutlined,
  StopOutlined,
} from '@ant-design/icons';
import { Breadcrumb, Grid, Input, Select, Skeleton } from 'antd';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { BoardCard, BoardColumn, PipelineBoard, ReviewStatus } from '../../api/types';
import { REVIEW_STATUS, vacancyApplicantsPath } from '../../dashboard/applicants';
import {
  INACTIVE_STAGE,
  overviewParams,
  STAGE_SORTS,
  stageParams,
  type StageQuery,
  type StageSort,
} from '../../dashboard/pipelineBoard';
import { EmptyState } from '../dashboard/EmptyState';
import { Button } from '../ui/Button';
import { MoveMenu } from './MoveMenu';
import { StageCandidateList, StageCandidatesTable, type CandidateActionProps } from './StageCandidates';
import { ScorecardChip, StageIconTile, StageTypeBadge } from './stageVisuals';

/** How long typing pauses before the list filters. */
const SEARCH_DEBOUNCE_MS = 250;

/** Search, status filter and sort above a stage's list. The search keeps its own text and reports it after a pause. */
function StageFilters({
  query,
  onChange,
  statuses,
  blind,
}: Readonly<{
  query: StageQuery;
  onChange: (query: StageQuery) => void;
  /** The review statuses present in this stage: the only ones worth offering. */
  statuses: ReviewStatus[];
  blind: boolean;
}>) {
  const [draft, setDraft] = useState(query.q);
  // A query set from outside (Back, "Clear filters") replaces what was typed —
  // adjusted while rendering, as React recommends, rather than in an effect.
  const [synced, setSynced] = useState(query.q);
  if (query.q !== synced) {
    setSynced(query.q);
    setDraft(query.q);
  }

  useEffect(() => {
    if (draft === query.q) return undefined;
    const timer = window.setTimeout(() => onChange({ ...query, q: draft }), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [draft, query, onChange]);

  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="w-full sm:w-64">
        <label htmlFor="stage-search" className="sr-only">
          Search candidates in this stage by name
        </label>
        <Input
          id="stage-search"
          type="search"
          allowClear
          value={blind ? '' : draft}
          disabled={blind}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={100}
          placeholder={blind ? 'Search is off in blind mode' : 'Search by name'}
          prefix={<SearchOutlined aria-hidden className="text-slate-400" />}
          aria-describedby={blind ? 'stage-search-blind' : undefined}
        />
        {blind && (
          <span id="stage-search-blind" className="sr-only">
            Names are hidden on this vacancy, so they cannot be searched.
          </span>
        )}
      </div>
      <div className="min-w-48 flex-1 sm:flex-none">
        <label htmlFor="stage-review" className="sr-only">
          Filter by review status
        </label>
        <Select<ReviewStatus[]>
          id="stage-review"
          mode="multiple"
          allowClear
          maxTagCount="responsive"
          className="w-full sm:w-56"
          placeholder="All statuses"
          value={query.review}
          onChange={(review) => onChange({ ...query, review })}
          options={statuses.map((status) => ({ value: status, label: REVIEW_STATUS[status].label }))}
        />
      </div>
      <div className="flex items-center gap-2 sm:ml-auto">
        <label htmlFor="stage-sort" className="text-small text-slate-600">
          Sort
        </label>
        <Select<StageSort>
          id="stage-sort"
          className="min-w-48"
          value={query.sort}
          onChange={(sort) => onChange({ ...query, sort })}
          options={STAGE_SORTS}
        />
      </div>
    </div>
  );
}

/**
 * One stage, opened from the overview: who is in it, how they compare, and
 * what can be done with them.
 *
 * <p>A breadcrumb and "All stages" lead back to the overview (so does the
 * browser's Back: opening a stage is a step of its own), and the arrows step
 * to the stages either side. The search, status filter and sort live in the
 * address, so a reload or a shared link shows the same list.</p>
 *
 * <p>Someone who may move candidates gets "Move to" on each row, and ticks
 * rows to move several at once; a manual-review applicant also gets "Send to
 * interview" — the same decision as in the applicant panel. An interview round
 * can have its scorecard defined from its header.</p>
 */
export function StageDetails({
  board,
  stageId,
  jobId,
  jobTitle,
  cards,
  shown,
  loading,
  query,
  onQueryChange,
  now,
  canDefineScorecard,
  canOpenApplicants,
  onMoveMany,
  onDefineScorecard,
  actions,
}: Readonly<{
  board: PipelineBoard;
  /** A stage id, or {@link INACTIVE_STAGE} for the rejected and withdrawn list. */
  stageId: string;
  jobId: string;
  /** Named in the breadcrumb on the Pipeline page; the vacancy's own page names it already. */
  jobTitle?: string;
  /** Everyone in the stage. */
  cards: BoardCard[];
  /** The same, searched, filtered and sorted. */
  shown: BoardCard[];
  /** The rejected and withdrawn list is still on its way. */
  loading: boolean;
  query: StageQuery;
  onQueryChange: (query: StageQuery) => void;
  now: number;
  canDefineScorecard: boolean;
  canOpenApplicants: boolean;
  onMoveMany: (cards: BoardCard[], toStageId: string) => void;
  onDefineScorecard: (stage: BoardColumn) => void;
  actions: CandidateActionProps;
}>) {
  const [params] = useSearchParams();
  const screens = Grid.useBreakpoint();
  const [selected, setSelected] = useState<string[]>([]);

  const inactive = stageId === INACTIVE_STAGE;
  const stage = inactive ? null : (board.stages.find((s) => s.id === stageId) ?? null);
  const index = stage ? board.stages.indexOf(stage) : -1;
  const previous = index > 0 ? board.stages[index - 1] : null;
  const next = index >= 0 && index < board.stages.length - 1 ? board.stages[index + 1] : null;
  const overview = `?${overviewParams(params).toString()}`;
  const name = stage?.name ?? 'Rejected & withdrawn';

  // Ticked rows that are still here (a move or a reload takes them away).
  const picked = selected.filter((id) => shown.some((card) => card.applicationId === id));
  const filtered = query.q.trim() !== '' || query.review.length > 0;
  const statuses = [...new Set(cards.map((card) => card.reviewStatus))];
  // The table (and ticking rows) needs a wide screen; below that the list is cards.
  const selectable = actions.canMove && !inactive && !!screens.xl;

  const empty = filtered ? (
    <EmptyState
      icon={SearchOutlined}
      title="No candidates match these filters"
      description="Try another name, or clear the filters to see everyone in this stage."
      action={
        <Button size="sm" onClick={() => onQueryChange({ q: '', review: [], sort: query.sort })}>
          Clear filters
        </Button>
      }
    />
  ) : (
    <EmptyState
      icon={inactive ? StopOutlined : FormOutlined}
      title={inactive ? 'No rejected or withdrawn candidates' : 'No candidates in this stage'}
      description={inactive ? 'Everyone who applied is still in the process.' : 'Candidates appear here as they move into this stage.'}
    />
  );

  const listActions: CandidateActionProps = inactive ? { ...actions, canMove: false, canSend: false } : actions;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Breadcrumb
          items={[
            { title: <Link to={overview}>Pipeline</Link> },
            ...(jobTitle ? [{ title: <span className="text-slate-600">{jobTitle}</span> }] : []),
            { title: <span aria-current="page">{name}</span> },
          ]}
        />
        <span className="flex items-center gap-1">
          {previous && (
            <Link
              to={`?${stageParams(params, previous.id).toString()}`}
              aria-label={`Previous stage: ${previous.name}`}
              className="inline-flex size-8 items-center justify-center rounded-lg text-slate-600 no-underline hover:bg-slate-100"
            >
              <LeftOutlined aria-hidden />
            </Link>
          )}
          {next && (
            <Link
              to={`?${stageParams(params, next.id).toString()}`}
              aria-label={`Next stage: ${next.name}`}
              className="inline-flex size-8 items-center justify-center rounded-lg text-slate-600 no-underline hover:bg-slate-100"
            >
              <RightOutlined aria-hidden />
            </Link>
          )}
        </span>
      </div>

      <header className="flex flex-wrap items-start gap-4 rounded-xl border border-solid border-slate-200 bg-canvas p-4">
        <Link
          to={overview}
          className="inline-flex items-center gap-1.5 self-center rounded-lg px-2 py-1 text-small font-medium text-slate-600 no-underline hover:bg-slate-100 hover:text-slate-900"
        >
          <ArrowLeftOutlined aria-hidden className="text-[12px]" />
          All stages
        </Link>
        <span aria-hidden className="hidden w-px self-stretch bg-slate-200 sm:block" />
        <div className="flex min-w-60 flex-1 items-start gap-3">
          {stage ? (
            <StageIconTile type={stage.type} size="lg" />
          ) : (
            <span aria-hidden className="inline-flex size-12 items-center justify-center rounded-xl bg-slate-100 text-[20px] text-slate-500">
              <StopOutlined />
            </span>
          )}
          <div className="min-w-0">
            <h2 className="m-0 break-words text-title font-semibold text-slate-900">{name}</h2>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              {stage && <StageTypeBadge stage={stage} stages={board.stages} />}
              <span className="text-small text-slate-600">
                {cards.length} {cards.length === 1 ? 'candidate' : 'candidates'}
              </span>
              {stage && <ScorecardChip stage={stage} />}
              {inactive && <span className="text-caption text-slate-500">Out of the process. They can't be moved.</span>}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {stage?.type === 'INTERVIEW' && canDefineScorecard && (
            <Button
              size="sm"
              variant={stage.scorecardDefined === false ? 'primary' : 'secondary'}
              icon={<FormOutlined aria-hidden />}
              onClick={() => onDefineScorecard(stage)}
            >
              {stage.scorecardDefined === false ? 'Define scorecard' : 'Edit scorecard'}
            </Button>
          )}
          {canOpenApplicants && (
            <Link
              to={vacancyApplicantsPath(jobId)}
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-small font-medium text-primary-700 no-underline hover:bg-primary-50"
            >
              Open in Applicants
              <ExportOutlined aria-hidden className="text-[12px]" />
            </Link>
          )}
        </div>
      </header>

      <StageFilters query={query} onChange={onQueryChange} statuses={statuses} blind={board.blind} />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p role="status" className="m-0 text-small text-slate-600">
          {filtered ? `Showing ${shown.length} of ${cards.length} candidates` : `${cards.length} ${cards.length === 1 ? 'candidate' : 'candidates'}`}
          {board.blind && <span className="ml-2 text-caption text-slate-500">Blind mode: names are hidden.</span>}
        </p>
        {filtered && (
          <Button size="sm" variant="ghost" onClick={() => onQueryChange({ q: '', review: [], sort: query.sort })}>
            Clear filters
          </Button>
        )}
      </div>

      {loading ? (
        <div aria-busy="true" className="flex flex-col gap-3">
          <span className="sr-only">Loading the candidates…</span>
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} active avatar={{ size: 'small' }} paragraph={{ rows: 1 }} title={false} />
          ))}
        </div>
      ) : !screens.xl ? (
        <StageCandidateList
          cards={shown}
          thresholds={board.thresholds}
          now={now}
          empty={empty}
          actions={listActions}
        />
      ) : (
        <StageCandidatesTable
          cards={shown}
          thresholds={board.thresholds}
          now={now}
          sort={query.sort}
          onSortChange={(sort) => onQueryChange({ ...query, sort })}
          selectable={selectable}
          selected={picked}
          onSelectedChange={setSelected}
          empty={empty}
          actions={listActions}
        />
      )}

      {selectable && picked.length > 0 && (
        <div
          role="region"
          aria-label="Selected candidates"
          className="sticky bottom-3 z-10 flex flex-wrap items-center gap-3 rounded-xl border border-solid border-slate-200 bg-surface px-4 py-2.5 shadow-md"
        >
          <span className="text-small font-semibold text-slate-900">{picked.length} selected</span>
          <MoveMenu
            look="button"
            stages={board.stages}
            currentStageId={stage?.id}
            ariaLabel="Move the selected candidates to another stage"
            onSelect={(toStageId) => {
              const chosen = shown.filter((card) => picked.includes(card.applicationId));
              setSelected([]);
              onMoveMany(chosen, toStageId);
            }}
          />
          <Button size="sm" variant="ghost" onClick={() => setSelected([])}>
            Clear selection
          </Button>
        </div>
      )}
    </div>
  );
}
