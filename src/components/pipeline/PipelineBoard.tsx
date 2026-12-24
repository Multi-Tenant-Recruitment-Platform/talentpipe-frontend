import {
  ApartmentOutlined,
  ArrowLeftOutlined,
  EyeInvisibleOutlined,
  InfoCircleOutlined,
  ReloadOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import { Skeleton } from 'antd';
import { useCallback, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { BoardCard, PipelineBoard as PipelineBoardData } from '../../api/types';
import { useCan } from '../../auth/useCan';
import {
  activeCards,
  cardsByStage,
  filterStageCards,
  inactiveByStage,
  overviewParams,
  parsePipelineView,
  parseStageQuery,
  sortStageCards,
  toApplicantRow,
  writeStageQuery,
  type StageQuery,
} from '../../dashboard/pipelineBoard';
import { useJobPipeline } from '../../dashboard/useJobPipeline';
import { usePipelineBoard } from '../../dashboard/usePipelineBoard';
import { ApplicantReviewDrawer } from '../applicants/ApplicantReviewDrawer';
import { StageHistoryDrawer } from '../applicants/StageHistoryDrawer';
import { EmptyState } from '../dashboard/EmptyState';
import { ErrorState } from '../dashboard/ErrorState';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { ScorecardEditor } from '../scorecards/ScorecardEditor';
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
 * A vacancy's live pipeline, in two views that share one set of data: the
 * **Stage overview** (the default — the job's own pipeline as a flow of its
 * stages) and one **stage's details** (its candidates in a list to search,
 * filter and sort, then those who stopped there). Used on the Pipeline page
 * and on a vacancy's Pipeline tab.
 *
 * <p>Which stage and the list's search, filter and sort all live in the
 * address (`?stage=`, `?q=`, `?review=`, `?sort=`), so a
 * reload or a shared link shows the same thing and Back steps out of a stage.
 * Clicking a candidate opens their application over it (`?applicant=`).</p>
 *
 * <p>It shows, it doesn't move: the server places candidates by their
 * screening score, and a manual-review decision is taken in the application
 * (View), as on the Applicants page. Interview rounds can have their
 * scorecard defined from their stage.</p>
 */
export function PipelineBoard({ jobId, jobTitle }: Readonly<{ jobId: string; jobTitle?: string }>) {
  const allow = useCan();
  // Whoever manages vacancies or schedules interviews may define a round's scorecard.
  const canDefineScorecard = allow('scorecards.manage');
  const canEditVacancy = allow('jobs.manage');
  const canOpenApplicants = allow('jobs.view');
  const [params, setParams] = useSearchParams();
  const view = parsePipelineView(params);
  const query = useMemo(() => parseStageQuery(params), [params]);
  const { state, scorecardSaved, refresh, retry } = usePipelineBoard(jobId);
  const pipeline = useJobPipeline(jobId);
  const board = state.status === 'ready' ? state.board : null;
  const [editing, setEditing] = useState<{ stageId: string; stageName: string } | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [historyFor, setHistoryFor] = useState<BoardCard | null>(null);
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
          canEditVacancy ? (
            <Link to={`/dashboard/jobs/${encodeURIComponent(jobId)}/edit`}>Edit the vacancy</Link>
          ) : undefined
        }
      />
    );
  }

  const openId = params.get(APPLICANT_PARAM);
  const drawerCards = view.kind === 'stage' ? shown : activeCards(data);
  const unknownStage = view.kind === 'stage' && !data.stages.some((stage) => stage.id === view.stageId);

  let body;
  if (unknownStage) {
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
        onDefineScorecard={(stage) => {
          setSaved(null);
          setEditing({ stageId: stage.id, stageName: stage.name });
        }}
        onHistory={setHistoryFor}
        onOpen={openApplicant}
      />
    );
  } else {
    body = <StageOverview board={data} pipeline={pipeline} />;
  }

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="m-0 flex max-w-prose items-start gap-1.5 text-caption text-slate-500">
          <InfoCircleOutlined aria-hidden className="mt-0.5 text-slate-400" />
          Candidates move through the stages on their screening score and interview results. Open an application to decide
          on someone waiting for review.
        </p>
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

      {saved && (
        <Alert tone="success" role="status" className="mb-4" onDismiss={() => setSaved(null)}>
          Scorecard saved for <strong>{saved}</strong>.
        </Alert>
      )}

      {body}

      {editing && (
        <ScorecardEditor
          key={editing.stageId}
          open
          jobId={jobId}
          stageId={editing.stageId}
          stageName={editing.stageName}
          onClose={() => setEditing(null)}
          onSaved={() => {
            scorecardSaved(editing.stageId);
            setSaved(editing.stageName);
            setEditing(null);
          }}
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
    </div>
  );
}
