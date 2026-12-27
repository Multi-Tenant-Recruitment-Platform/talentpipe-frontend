import {
  ArrowLeftOutlined,
  ExportOutlined,
  FormOutlined,
  InfoCircleOutlined,
  LeftOutlined,
  RightOutlined,
  SearchOutlined,
  StopOutlined,
} from '@ant-design/icons';
import { Breadcrumb, Grid, Input, Select } from 'antd';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { BoardCard, BoardColumn, PipelineBoard, ReviewStatus } from '../../api/types';
import { REVIEW_STATUS, vacancyApplicantsPath } from '../../dashboard/applicants';
import {
  benchmarkFor,
  isInactive,
  leftProcessText,
  overviewParams,
  STAGE_SORTS,
  stageGuide,
  stageParams,
  stageRule,
  type StageQuery,
  type StageSort,
} from '../../dashboard/pipelineBoard';
import type { JobPipelineInfo } from '../../dashboard/useJobPipeline';
import { EmptyState } from '../dashboard/EmptyState';
import { Button } from '../ui/Button';
import { StageCandidateList, StageCandidatesTable, type MoveControls } from './StageCandidates';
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

/** One group of a stage's candidates: a table on a wide screen, cards below that. */
function CandidateGroup({
  cards,
  wide,
  board,
  now,
  query,
  onQueryChange,
  empty,
  onOpen,
  onHistory,
  controls,
  label,
}: Readonly<{
  cards: BoardCard[];
  wide: boolean;
  board: PipelineBoard;
  now: number;
  query: StageQuery;
  onQueryChange: (query: StageQuery) => void;
  empty: ReactNode;
  onOpen: (card: BoardCard) => void;
  onHistory: (card: BoardCard) => void;
  controls: MoveControls;
  label: string;
}>) {
  return wide ? (
    <StageCandidatesTable
      cards={cards}
      thresholds={board.thresholds}
      now={now}
      sort={query.sort}
      onSortChange={(sort) => onQueryChange({ ...query, sort })}
      empty={empty}
      onOpen={onOpen}
      onHistory={onHistory}
      controls={controls}
      label={label}
    />
  ) : (
    <StageCandidateList
      cards={cards}
      thresholds={board.thresholds}
      now={now}
      empty={empty}
      onOpen={onOpen}
      onHistory={onHistory}
      controls={controls}
      label={label}
    />
  );
}

/**
 * One stage, opened from the overview: who is in it, how they compare, and
 * who stopped here.
 *
 * <p>A breadcrumb and "All stages" lead back to the overview (so does the
 * browser's Back: opening a stage is a step of its own), and the arrows step
 * to the stages either side. The search, status filter and sort live in the
 * address, so a reload or a shared link shows the same list.</p>
 *
 * <p>The header says by which rule the server moves candidates on; someone who
 * may move them can also do it by hand, with "Move to" on each candidate. Those
 * still in the stage come first; those rejected or withdrawn here follow in a
 * section of their own. View opens an application, where a manual-review
 * decision is taken. An interview round can have its
 * scorecard defined from its header.</p>
 */
export function StageDetails({
  board,
  stageId,
  jobId,
  jobTitle,
  cards,
  shown,
  query,
  onQueryChange,
  now,
  canDefineScorecard,
  canOpenApplicants,
  pipeline,
  onDefineScorecard,
  onHistory,
  onOpen,
  controls,
}: Readonly<{
  board: PipelineBoard;
  stageId: string;
  jobId: string;
  /** Named in the breadcrumb on the Pipeline page; the vacancy's own page names it already. */
  jobTitle?: string;
  /** Everyone in the stage, rejected and withdrawn included. */
  cards: BoardCard[];
  /** The same, searched, filtered and sorted. */
  shown: BoardCard[];
  query: StageQuery;
  onQueryChange: (query: StageQuery) => void;
  now: number;
  canDefineScorecard: boolean;
  canOpenApplicants: boolean;
  /** The job's saved pipeline, for a round's benchmark; null while it loads or when it can't be read. */
  pipeline: JobPipelineInfo | null;
  onDefineScorecard: (stage: BoardColumn) => void;
  onHistory: (card: BoardCard) => void;
  onOpen: (card: BoardCard) => void;
  controls: MoveControls;
}>) {
  const [params] = useSearchParams();
  const screens = Grid.useBreakpoint();

  const stage = board.stages.find((s) => s.id === stageId) ?? null;
  if (!stage) return null;
  const index = board.stages.indexOf(stage);
  const previous = index > 0 ? board.stages[index - 1] : null;
  const next = index < board.stages.length - 1 ? board.stages[index + 1] : null;
  const overview = `?${overviewParams(params).toString()}`;
  const benchmark = benchmarkFor(stage, pipeline?.stages ?? null);
  const thresholds = board.thresholds ?? null;
  const rule = stageRule(stage, { thresholds, benchmark });
  const guide = stageGuide(stage, { thresholds, benchmark });

  const active = cards.filter((card) => !isInactive(card));
  const left = cards.filter(isInactive);
  const leftText = leftProcessText(left);
  const shownActive = shown.filter((card) => !isInactive(card));
  const shownLeft = shown.filter(isInactive);
  const filtered = query.q.trim() !== '' || query.review.length > 0;
  const statuses = [...new Set(cards.map((card) => card.reviewStatus))];
  const wide = !!screens.xl;
  const clear = () => onQueryChange({ q: '', review: [], sort: query.sort });

  const empty = filtered ? (
    <EmptyState
      icon={SearchOutlined}
      title="No candidates match these filters"
      description="Try another name, or clear the filters to see everyone in this stage."
      action={
        <Button size="sm" onClick={clear}>
          Clear filters
        </Button>
      }
    />
  ) : (
    <EmptyState
      icon={FormOutlined}
      title="No one is in this stage right now"
      description="Candidates appear here as they reach this stage."
    />
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Breadcrumb
          items={[
            { title: <Link to={overview}>Pipeline</Link> },
            ...(jobTitle ? [{ title: <span className="text-slate-600">{jobTitle}</span> }] : []),
            { title: <span aria-current="page">{stage.name}</span> },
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
          <StageIconTile type={stage.type} size="lg" />
          <div className="min-w-0">
            <h2 className="m-0 break-words text-title font-semibold text-slate-900">{stage.name}</h2>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <StageTypeBadge stage={stage} stages={board.stages} />
              <span className="text-small text-slate-600">
                {active.length} {active.length === 1 ? 'candidate' : 'candidates'}
                {leftText && <span className="text-slate-500"> · {leftText}</span>}
              </span>
              {rule && (
                <span className="rounded-pill bg-surface px-2 py-0.5 text-caption font-medium text-slate-700 ring-1 ring-slate-200">
                  {rule.text}
                </span>
              )}
              <ScorecardChip stage={stage} />
            </div>
            {guide && (
              <p className="m-0 mt-2 flex max-w-prose items-start gap-1.5 text-caption text-slate-600" data-testid="stage-guide">
                <InfoCircleOutlined aria-hidden className="mt-0.5 text-slate-400" />
                {guide}
              </p>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {stage.type === 'INTERVIEW' && canDefineScorecard && (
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

      {(filtered || board.blind) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p role="status" className="m-0 text-small text-slate-600">
            {filtered && `Showing ${shown.length} of ${cards.length} candidates`}
            {board.blind && <span className={filtered ? 'ml-2 text-caption text-slate-500' : 'text-caption text-slate-500'}>Blind mode: names are hidden.</span>}
          </p>
          {filtered && (
            <Button size="sm" variant="ghost" onClick={clear}>
              Clear filters
            </Button>
          )}
        </div>
      )}

      <CandidateGroup
        cards={shownActive}
        wide={wide}
        board={board}
        now={now}
        query={query}
        onQueryChange={onQueryChange}
        empty={empty}
        onOpen={onOpen}
        onHistory={onHistory}
        controls={controls}
        label={`Candidates in ${stage.name}`}
      />

      {left.length > 0 && (
        <section aria-labelledby="stage-left-heading" className="flex flex-col gap-3" data-testid="stage-left">
          <div className="flex items-start gap-2.5 border-0 border-t border-solid border-slate-200 pt-5">
            <StopOutlined aria-hidden className="mt-0.5 text-[15px] text-slate-400" />
            <div>
              <h3 id="stage-left-heading" className="m-0 text-body font-semibold text-slate-800">
                Rejected &amp; withdrawn at this stage ({left.length})
              </h3>
              <p className="m-0 mt-0.5 text-caption text-slate-500">They stopped here and are out of the process.</p>
            </div>
          </div>
          {shownLeft.length > 0 ? (
            <CandidateGroup
              cards={shownLeft}
              wide={wide}
              board={board}
              now={now}
              query={query}
              onQueryChange={onQueryChange}
              empty={null}
              onOpen={onOpen}
              onHistory={onHistory}
              controls={controls}
              label={`Rejected and withdrawn at ${stage.name}`}
            />
          ) : (
            <p className="m-0 text-small text-slate-500">None of them match these filters.</p>
          )}
        </section>
      )}
    </div>
  );
}
