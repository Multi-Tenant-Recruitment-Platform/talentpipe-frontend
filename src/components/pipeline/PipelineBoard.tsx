import {
  ApartmentOutlined,
  AppstoreOutlined,
  ArrowLeftOutlined,
  EyeInvisibleOutlined,
  InfoCircleOutlined,
  ProjectOutlined,
  ReloadOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import { Radio, Skeleton } from 'antd';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { BoardCard, PipelineBoard as PipelineBoardData } from '../../api/types';
import { useCan } from '../../auth/useCan';
import {
  activeCards,
  boardParams,
  cardsByStage,
  filterStageCards,
  inactiveByStage,
  inactiveCards,
  overviewParams,
  parsePipelineView,
  parseStageQuery,
  sortStageCards,
  toApplicantRow,
  writeStageQuery,
  type StageQuery,
} from '../../dashboard/pipelineBoard';
import { useJobPipeline } from '../../dashboard/useJobPipeline';
import { usePipelineActions } from '../../dashboard/usePipelineActions';
import { usePipelineBoard } from '../../dashboard/usePipelineBoard';
import { ApplicantReviewDrawer } from '../applicants/ApplicantReviewDrawer';
import { StageHistoryDrawer } from '../applicants/StageHistoryDrawer';
import { ScheduleInterviewModal } from '../interviews/ScheduleInterviewModal';
import { EmptyState } from '../dashboard/EmptyState';
import { ErrorState } from '../dashboard/ErrorState';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { HireDialog } from './HireDialog';
import { KanbanView } from './KanbanView';
import { PipelineNotices } from './PipelineNotices';
import { ScorecardDrawer } from './ScorecardDrawer';
import { StageDetails } from './StageDetails';
import { StageOverview } from './StageOverview';

/** The search parameter that opens one candidate's application over the pipeline. */
export const APPLICANT_PARAM = 'applicant';

function PipelineSkeleton() {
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
      <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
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
 * A vacancy's live pipeline, in three views that share one set of data: the
 * **Stage overview** (the default — the job's own pipeline as a flow of its
 * stages), one **stage's details** (its candidates in a list to search, filter
 * and sort, then those who stopped there), and the **Kanban board** (a column
 * per stage, with drag and drop). Used on the Pipeline page and on a vacancy's
 * Pipeline tab.
 *
 * <p>Which view, which stage and the list's search, filter and sort all live in
 * the address (`?view=board`, `?stage=`, `?q=`, `?review=`, `?sort=`), so a
 * reload or a shared link shows the same thing and Back steps out of a stage.
 * Clicking a candidate opens their application over it (`?applicant=`).</p>
 *
 * <p>Someone who may move candidates (`pipeline.manage`) drags them on the
 * board, or uses "Move to" there and in a stage's list; everyone else sees no
 * move controls. A move shows at once and goes back if the server refuses. A
 * move into an interview round with no scorecard is refused with a way to
 * define the scorecard right here, then to move again. A move that marks
 * someone hired, or undoes it, asks first.</p>
 */
export function PipelineBoard({ jobId, jobTitle }: Readonly<{ jobId: string; jobTitle?: string }>) {
  const allow = useCan();
  const canMove = allow('pipeline.manage');
  const canDefineScorecard = allow('scorecards.edit');
  const canOpenApplicants = allow('jobs.view');
  const canSchedule = allow('interviews.schedule');
  const [params, setParams] = useSearchParams();
  const view = parsePipelineView(params);
  const query = useMemo(() => parseStageQuery(params), [params]);
  const { state, pending, move, setDragging, scorecardSaved, refresh, retry } = usePipelineBoard(jobId);
  const pipeline = useJobPipeline(jobId);
  const board = state.status === 'ready' ? state.board : null;
  const actions = usePipelineActions({ board, move, scorecardSaved });
  const { editing } = actions;
  const content = useRef<HTMLDivElement>(null);
  const [showInactive, setShowInactive] = useState(false);
  const [historyFor, setHistoryFor] = useState<BoardCard | null>(null);
  const [scheduleFor, setScheduleFor] = useState<BoardCard | null>(null);
  const [scheduleNotice, setScheduleNotice] = useState<string | null>(null);
  // When "days in stage" is counted to. Fixed while the page is open, so a list doesn't reorder on its own.
  const [now] = useState(() => Date.now());

  const onQueryChange = useCallback(
    (next: StageQuery) => setParams((current) => writeStageQuery(current, next), { replace: true }),
    [setParams],
  );

  const stageId = view.kind === 'stage' ? view.stageId : null;
  const stageCards = useMemo<BoardCard[]>(() => {
    if (!board || stageId === null) return [];
    // Those still in the stage, then those who stopped there.
    return [...(cardsByStage(board).get(stageId) ?? []), ...(inactiveByStage(board).get(stageId) ?? [])];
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

  if (state.status === 'loading') return <PipelineSkeleton />;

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
          allow('jobs.manage') ? (
            <Link to={`/dashboard/jobs/${encodeURIComponent(jobId)}/edit`}>Edit the vacancy</Link>
          ) : undefined
        }
      />
    );
  }

  const openId = params.get(APPLICANT_PARAM);
  // What Previous and Next walk in the applicant panel: the cards as shown.
  const boardCards = view.kind === 'board' && showInactive ? [...activeCards(data), ...inactiveCards(data)] : activeCards(data);
  const drawerCards = view.kind === 'stage' ? shown : boardCards;
  const onMove = (card: BoardCard, toStageId: string) => void actions.moveCard(card, toStageId);
  const unknownStage = view.kind === 'stage' && !data.stages.some((stage) => stage.id === view.stageId);

  let body;
  if (view.kind === 'board') {
    body = (
      <KanbanView
        board={data}
        canMove={canMove}
        pending={pending}
        showInactive={showInactive}
        onShowInactiveChange={setShowInactive}
        onMove={onMove}
        onHistory={setHistoryFor}
        onOpen={openApplicant}
        onDragging={setDragging}
        canSchedule={canSchedule}
        onSchedule={setScheduleFor}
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
        query={query}
        onQueryChange={onQueryChange}
        now={now}
        canDefineScorecard={canDefineScorecard}
        canOpenApplicants={canOpenApplicants}
        pipeline={pipeline}
        onDefineScorecard={(stage) => actions.defineScorecard(stage.id)}
        onHistory={setHistoryFor}
        onOpen={openApplicant}
        controls={{
          stages: data.stages,
          canMove,
          pending,
          onMove,
          canSchedule,
          onSchedule: setScheduleFor,
        }}
      />
    );
  } else {
    body = <StageOverview board={data} pipeline={pipeline} />;
  }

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

      <p className="m-0 mb-4 flex max-w-prose items-start gap-1.5 text-caption text-slate-500">
        <InfoCircleOutlined aria-hidden className="mt-0.5 text-slate-400" />
        {canMove
          ? 'You decide who moves on; the AI score is advice. Drag a card on the Kanban board, or use Move to.'
          : 'You can view this pipeline. Moving candidates needs permission to manage applicants.'}
      </p>

      {scheduleNotice && (
        <Alert tone="success" className="mb-4">
          {scheduleNotice}
        </Alert>
      )}

      <PipelineNotices actions={actions} canDefineScorecard={canDefineScorecard} />

      {/* Takes focus once a hire is confirmed: the card, and the control that asked, move away. */}
      <div ref={content} tabIndex={-1} className="outline-none">
        {body}
      </div>

      <HireDialog
        confirming={actions.confirming}
        blind={data.blind}
        onConfirm={() => {
          content.current?.focus({ preventScroll: true });
          void actions.confirmHireChange();
        }}
        onCancel={actions.cancelHireChange}
      />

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

      {historyFor && (
        <StageHistoryDrawer
          applicationId={historyFor.applicationId}
          candidateName={historyFor.candidateName}
          open
          onClose={() => setHistoryFor(null)}
        />
      )}

      {scheduleFor && (
        <ScheduleInterviewModal
          key={scheduleFor.applicationId}
          open
          applicationId={scheduleFor.applicationId}
          jobId={jobId}
          candidateName={scheduleFor.candidateName}
          stages={data.stages}
          defaultStageId={scheduleFor.stageId}
          onClose={() => setScheduleFor(null)}
          onSaved={() => setScheduleNotice(`Interview scheduled for ${scheduleFor.candidateName}.`)}
        />
      )}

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
          onScorecardRequired={(applicationId, stageId) => {
            // "Send to interview" goes to the first round. The way to define its scorecard is on the page behind.
            const card = data.cards.find((c) => c.applicationId === applicationId);
            const round = stageId ?? data.stages.find((stage) => stage.type === 'INTERVIEW')?.id;
            closeApplicant();
            if (card && round) actions.block(card, round);
          }}
        />
      )}
    </div>
  );
}
