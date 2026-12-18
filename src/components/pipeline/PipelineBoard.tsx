import {
  ApartmentOutlined,
  AppstoreOutlined,
  ArrowLeftOutlined,
  EyeInvisibleOutlined,
  ProjectOutlined,
  ReloadOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import { Radio, Skeleton } from 'antd';
import { useCallback, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { BoardCard, PipelineBoard as PipelineBoardData } from '../../api/types';
import { useCan } from '../../auth/useCan';
import {
  boardParams,
  cardsByStage,
  filterStageCards,
  INACTIVE_STAGE,
  inactiveCards,
  kanbanCards,
  overviewParams,
  parsePipelineView,
  parseStageQuery,
  sortStageCards,
  toApplicantRow,
  writeStageQuery,
  type PipelineView,
  type StageQuery,
} from '../../dashboard/pipelineBoard';
import { usePipelineActions } from '../../dashboard/usePipelineActions';
import { usePipelineBoard } from '../../dashboard/usePipelineBoard';
import { ApplicantReviewDrawer } from '../applicants/ApplicantReviewDrawer';
import { SendToInterviewDialog } from '../applicants/SendToInterviewDialog';
import { EmptyState } from '../dashboard/EmptyState';
import { ErrorState } from '../dashboard/ErrorState';
import { Button } from '../ui/Button';
import { KanbanView } from './KanbanView';
import { PipelineNotices } from './PipelineNotices';
import { ScorecardDrawer } from './ScorecardDrawer';
import { StageDetails } from './StageDetails';
import { StageOverview } from './StageOverview';

/** The search parameter that opens one candidate's application over the pipeline. */
export const APPLICANT_PARAM = 'applicant';

function PipelineSkeleton({ view }: Readonly<{ view: PipelineView }>) {
  if (view.kind === 'board') {
    return (
      <div aria-busy="true" data-testid="board-skeleton" className="flex gap-4 overflow-hidden">
        <span className="sr-only">Loading the pipeline…</span>
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="w-80 shrink-0 rounded-xl bg-sunken p-3">
            <Skeleton active title={{ width: '50%' }} paragraph={false} />
            <div className="mt-3 flex flex-col gap-2">
              {Array.from({ length: 3 - (i % 2) }, (_, j) => (
                <div key={j} className="rounded-lg bg-white p-3">
                  <Skeleton active avatar={{ size: 'small' }} paragraph={{ rows: 1 }} title={false} />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div aria-busy="true" data-testid="board-skeleton" className="flex flex-col gap-6">
      <span className="sr-only">Loading the pipeline…</span>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="rounded-xl border border-solid border-slate-200 p-5">
            <Skeleton active title={{ width: '40%' }} paragraph={{ rows: 1, width: '70%' }} />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="h-48 rounded-xl border border-solid border-slate-200 p-5">
            <Skeleton active title={{ width: '60%' }} paragraph={{ rows: 3 }} />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * A vacancy's live pipeline, in three views that share one set of data and
 * actions: the **Stage overview** (the default — every stage as a card), one
 * **stage's details** (its candidates in a list to search, filter, sort and
 * act on), and the **Kanban board** (drag and drop). Used on the Pipeline page
 * and on a vacancy's Pipeline tab.
 *
 * <p>Which view, which stage and the list's search, filter and sort all live
 * in the address (`?view=board`, `?stage=`, `?q=`, `?review=`, `?sort=`), so a
 * reload or a shared link shows the same thing and Back steps out of a stage.
 * Clicking a candidate opens their application over it (`?applicant=`).</p>
 *
 * <p>Someone who may move candidates (`pipeline.manage`) moves them in any
 * view; a move shows at once and goes back if the server refuses. A move into
 * an interview round with no scorecard — or a "Send to interview" into one —
 * is refused with a way to define the scorecard right here, then to try
 * again.</p>
 */
export function PipelineBoard({ jobId, jobTitle }: Readonly<{ jobId: string; jobTitle?: string }>) {
  const allow = useCan();
  const canMove = allow('pipeline.manage');
  const canDefineScorecard = allow('jobs.manage');
  const canOpenApplicants = allow('jobs.view');
  const [params, setParams] = useSearchParams();
  const view = parsePipelineView(params);
  const query = useMemo(() => parseStageQuery(params), [params]);
  const [showInactive, setShowInactive] = useState(false);
  const inactiveStage = view.kind === 'stage' && view.stageId === INACTIVE_STAGE;
  const includeInactive = view.kind === 'board' ? showInactive : inactiveStage;
  const { state, pending, move, scorecardSaved, setPaused, refresh, retry } = usePipelineBoard(jobId, includeInactive);
  const board = state.status === 'ready' ? state.board : null;
  const actions = usePipelineActions({ board, move, scorecardSaved, refresh });
  // When "days in stage" is counted to. Fixed while the page is open, so a list doesn't reorder on its own.
  const [now] = useState(() => Date.now());

  const onQueryChange = useCallback(
    (next: StageQuery) => setParams((current) => writeStageQuery(current, next), { replace: true }),
    [setParams],
  );

  const stageId = view.kind === 'stage' ? view.stageId : null;
  const stageCards = useMemo<BoardCard[]>(() => {
    if (!board || stageId === null) return [];
    return stageId === INACTIVE_STAGE ? inactiveCards(board) : (cardsByStage(board).get(stageId) ?? []);
  }, [board, stageId]);
  const shown = useMemo(
    () => (board ? sortStageCards(filterStageCards(stageCards, query, board.blind), query.sort, now) : []),
    [board, stageCards, query, now],
  );

  function openApplicant(card: BoardCard) {
    const next = new URLSearchParams(params);
    next.set(APPLICANT_PARAM, card.applicationId);
    setParams(next);
  }

  function closeApplicant() {
    const next = new URLSearchParams(params);
    next.delete(APPLICANT_PARAM);
    setParams(next);
  }

  if (state.status === 'loading') return <PipelineSkeleton view={view} />;

  if (state.status === 'error') {
    return state.noAccess ? (
      <EmptyState icon={TeamOutlined} title="This job isn't available" description={state.message} />
    ) : (
      <ErrorState title="We couldn't load the pipeline" description={state.message} onRetry={retry} />
    );
  }

  const data: PipelineBoardData = state.board;

  if (data.stages.length === 0) {
    return (
      <EmptyState
        icon={ApartmentOutlined}
        title="This vacancy has no pipeline stages"
        description="Candidates are placed on a pipeline once the vacancy runs on a hiring pipeline."
        action={
          canDefineScorecard ? (
            <Link to={`/dashboard/jobs/${encodeURIComponent(jobId)}/edit`}>Edit the vacancy</Link>
          ) : undefined
        }
      />
    );
  }

  const openId = params.get(APPLICANT_PARAM);
  const drawerCards = view.kind === 'stage' ? shown : kanbanCards(data, view.kind === 'board' && includeInactive);
  const unknownStage =
    view.kind === 'stage' && !inactiveStage && !data.stages.some((stage) => stage.id === view.stageId);

  const rowActions = {
    stages: data.stages,
    canMove,
    // Sending to interview is a pipeline move too: the same permission, as in the applicant panel.
    canSend: canMove,
    pending,
    onMove: (card: BoardCard, toStageId: string) => void actions.move(card, toStageId),
    onSend: actions.requestSend,
    onOpen: openApplicant,
  };

  let body;
  if (view.kind === 'board') {
    body = (
      <KanbanView
        board={data}
        canMove={canMove}
        pending={pending}
        includeInactive={showInactive}
        onIncludeInactiveChange={setShowInactive}
        onMove={(card, toStageId) => void actions.move(card, toStageId)}
        onOpen={openApplicant}
        onDragging={setPaused}
      />
    );
  } else if (unknownStage) {
    body = (
      <EmptyState
        icon={ApartmentOutlined}
        title="This stage isn't part of the pipeline anymore"
        description="It may have been removed from the vacancy. Pick a stage from the overview."
        action={
          <Link to={`?${overviewParams(params).toString()}`} className="inline-flex items-center gap-1.5">
            <ArrowLeftOutlined aria-hidden />
            All stages
          </Link>
        }
      />
    );
  } else if (view.kind === 'stage') {
    body = (
      <StageDetails
        board={data}
        stageId={view.stageId}
        jobId={jobId}
        jobTitle={jobTitle}
        cards={stageCards}
        shown={shown}
        loading={inactiveStage && data.inactiveCount > 0 && stageCards.length === 0}
        query={query}
        onQueryChange={onQueryChange}
        now={now}
        canDefineScorecard={canDefineScorecard}
        canOpenApplicants={canOpenApplicants}
        onMoveMany={(cards, toStageId) => void actions.moveMany(cards, toStageId)}
        onDefineScorecard={(stage) => actions.defineScorecard({ stageId: stage.id, stageName: stage.name })}
        actions={rowActions}
      />
    );
  } else {
    body = <StageOverview board={data} />;
  }

  const editing = actions.editing;

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <fieldset className="m-0 min-w-0 border-0 p-0">
          <legend className="sr-only">Pipeline view</legend>
          <Radio.Group
            value={view.kind === 'board' ? 'board' : 'overview'}
            onChange={(e) => setParams(e.target.value === 'board' ? boardParams(params) : overviewParams(params))}
            optionType="button"
            options={[
              {
                value: 'overview',
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    <AppstoreOutlined aria-hidden />
                    Stage overview
                  </span>
                ),
              },
              {
                value: 'board',
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    <ProjectOutlined aria-hidden />
                    Kanban board
                  </span>
                ),
              },
            ]}
          />
        </fieldset>
        <div className="flex flex-wrap items-center gap-3">
          {data.blind && (
            <span className="inline-flex items-center gap-1.5 rounded-pill bg-highlight-bg px-2.5 py-0.5 text-caption font-medium text-highlight-text">
              <EyeInvisibleOutlined aria-hidden />
              Blind mode: names are hidden
            </span>
          )}
          <Button size="sm" variant="ghost" icon={<ReloadOutlined aria-hidden />} onClick={refresh}>
            Refresh
          </Button>
        </div>
      </div>

      {!canMove && (
        <p className="m-0 mb-4 text-caption text-slate-500">
          You can view this board. Moving candidates needs permission to manage the pipeline.
        </p>
      )}

      <PipelineNotices actions={actions} canDefineScorecard={canDefineScorecard} />

      {body}

      {editing && (
        <ScorecardDrawer
          key={editing.stageId}
          open
          jobId={jobId}
          stageId={editing.stageId}
          stageName={editing.stageName}
          onClose={actions.closeScorecard}
          onSaved={() => actions.onScorecardSaved(editing.stageId)}
        />
      )}

      <SendToInterviewDialog flow={actions.send} fallbackFocusId="stage-search" />

      {openId && (
        <ApplicantReviewDrawer
          applicationId={openId}
          rows={drawerCards.map((card) => toApplicantRow(card, data.stages))}
          onNavigate={(next) => {
            const nextParams = new URLSearchParams(params);
            nextParams.set(APPLICANT_PARAM, next);
            setParams(nextParams, { replace: true });
          }}
          onClose={closeApplicant}
          onChanged={refresh}
        />
      )}
    </div>
  );
}
