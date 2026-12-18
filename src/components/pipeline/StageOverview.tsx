import {
  ArrowRightOutlined,
  CommentOutlined,
  EyeOutlined,
  StopOutlined,
  TeamOutlined,
  TrophyOutlined,
} from '@ant-design/icons';
import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { BoardCard, BoardColumn, PipelineBoard } from '../../api/types';
import {
  boardSummary,
  cardsByStage,
  INACTIVE_STAGE,
  interviewRound,
  needsScorecard,
  STAGE_TONE,
  STAGE_TYPE_LABEL,
  stageParams,
  stageStats,
} from '../../dashboard/pipelineBoard';
import { StatCard } from '../dashboard/StatCard';
import { ScorecardChip, StageTypeBadge } from './stageVisuals';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** What a stage card says to a screen reader, in one line: its link text. */
function stageLabel(stage: BoardColumn, stages: BoardColumn[], cards: BoardCard[]): string {
  const stats = stageStats(cards);
  const round = interviewRound(stage, stages);
  const parts = [
    stage.name,
    round === null ? STAGE_TYPE_LABEL[stage.type] : `${STAGE_TYPE_LABEL[stage.type]} round ${round}`,
    plural(stage.count, 'candidate', 'candidates'),
  ];
  if (stats.needReview > 0) parts.push(`${stats.needReview} need review`);
  if (stage.type === 'INTERVIEW' && stage.scorecardDefined !== null) {
    parts.push(needsScorecard(stage) ? 'scorecard missing' : 'scorecard ready');
  }
  return parts.join(', ');
}

/** One stage, as a card that opens its candidate list. */
function StageCard({
  stage,
  stages,
  cards,
  step,
  to,
}: Readonly<{ stage: BoardColumn; stages: BoardColumn[]; cards: BoardCard[]; step: number; to: string }>) {
  const stats = stageStats(cards);
  const facts = [
    stats.needReview > 0 ? `${stats.needReview} need review` : null,
    stats.averageScore !== null ? `avg AI score ${stats.averageScore}` : null,
  ].filter(Boolean);

  return (
    <li className="min-w-0">
      <Link
        to={to}
        aria-label={stageLabel(stage, stages, cards)}
        data-testid={`stage-card-${stage.id}`}
        className="group relative flex h-full flex-col overflow-hidden rounded-xl border border-solid border-slate-200 bg-surface p-5 pt-6 no-underline shadow-xs transition duration-(--tp-motion-base) hover:-translate-y-0.5 hover:border-primary-200 hover:shadow-sm focus-visible:shadow-focus focus-visible:outline-none motion-reduce:transition-none motion-reduce:hover:translate-y-0"
      >
        <span aria-hidden className={`absolute inset-x-0 top-0 h-1 ${STAGE_TONE[stage.type].accent}`} />
        <div className="flex items-start justify-between gap-2">
          <StageTypeBadge stage={stage} stages={stages} />
          <span className="whitespace-nowrap text-caption text-slate-500">
            Step {step} of {stages.length}
          </span>
        </div>
        <h3 className="m-0 mt-3 break-words text-lead font-semibold text-slate-900">{stage.name}</h3>
        <p className="m-0 mt-2 flex items-baseline gap-1.5">
          <span className="text-display font-bold leading-none tabular-nums text-slate-900">{stage.count}</span>
          <span className="text-small text-slate-500">{stage.count === 1 ? 'candidate' : 'candidates'}</span>
        </p>
        <p className="m-0 mt-2 min-h-5 text-caption text-slate-500">
          {stage.count === 0 ? 'No candidates yet' : facts.join(' · ')}
        </p>
        {stage.type === 'INTERVIEW' && (
          <div className="mt-3">
            <ScorecardChip stage={stage} />
          </div>
        )}
        <span className="mt-auto inline-flex items-center gap-1 pt-4 text-small font-medium text-primary-700">
          View stage
          <ArrowRightOutlined
            aria-hidden
            className="text-[12px] transition-transform duration-(--tp-motion-base) group-hover:translate-x-0.5"
          />
        </span>
      </Link>
    </li>
  );
}

/**
 * The pipeline at a glance — the default view. Four figures across the job,
 * then every stage, in order, as a card in its stage-kind colour: how many
 * candidates are there, how many wait on a decision, and whether an interview
 * round is ready to take candidates. A card opens that stage's list.
 *
 * <p>Each card is a real link (`?stage=`), so it is reached with Tab, opened
 * with Enter, opened in a new tab, and Back returns here.</p>
 */
export function StageOverview({ board }: Readonly<{ board: PipelineBoard }>) {
  const [params] = useSearchParams();
  const columns = useMemo(() => cardsByStage(board), [board]);
  const summary = boardSummary(board);
  const linkTo = (stageId: string) => `?${stageParams(params, stageId).toString()}`;

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4" data-testid="pipeline-summary">
        <StatCard label="Active candidates" value={String(summary.active)} icon={TeamOutlined} />
        <StatCard label="Need review" value={String(summary.needReview)} icon={EyeOutlined} />
        <StatCard label="In interview" value={String(summary.interviewing)} icon={CommentOutlined} />
        <StatCard label="Onboarding" value={String(summary.onboarded)} icon={TrophyOutlined} />
      </div>

      <section aria-labelledby="pipeline-stages-heading">
        <h2 id="pipeline-stages-heading" className="m-0 mb-3 text-body font-semibold text-slate-900">
          Stages
        </h2>
        <ol className="m-0 grid list-none grid-cols-1 gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {board.stages.map((stage, index) => (
            <StageCard
              key={stage.id}
              stage={stage}
              stages={board.stages}
              cards={columns.get(stage.id) ?? []}
              step={index + 1}
              to={linkTo(stage.id)}
            />
          ))}
        </ol>

        {board.inactiveCount > 0 && (
          <Link
            to={linkTo(INACTIVE_STAGE)}
            data-testid="stage-card-inactive"
            className="group mt-4 flex items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-canvas px-5 py-3.5 no-underline transition duration-(--tp-motion-base) hover:border-slate-400 focus-visible:shadow-focus focus-visible:outline-none"
          >
            <StopOutlined aria-hidden className="text-[16px] text-slate-400" />
            <span className="min-w-0 flex-1">
              <span className="block text-small font-semibold text-slate-700">
                Rejected &amp; withdrawn ({board.inactiveCount})
              </span>
              <span className="block text-caption text-slate-500">Out of the process. Open the list to review them.</span>
            </span>
            <ArrowRightOutlined
              aria-hidden
              className="text-[12px] text-slate-500 transition-transform duration-(--tp-motion-base) group-hover:translate-x-0.5"
            />
          </Link>
        )}
      </section>
    </div>
  );
}
