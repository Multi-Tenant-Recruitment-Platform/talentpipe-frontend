import { ArrowRightOutlined, ExportOutlined, NodeIndexOutlined, StopOutlined } from '@ant-design/icons';
import { Link } from 'react-router-dom';
import type { ApplicantThresholds, BoardCard, BoardColumn } from '../../api/types';
import { useCan } from '../../auth/useCan';
import {
  benchmarkFor,
  interviewRound,
  leftProcessText,
  needsScorecard,
  STAGE_TONE,
  STAGE_TYPE_LABEL,
  stageRule,
  stageStats,
  type SavedStage,
  type StageRule,
} from '../../dashboard/pipelineBoard';
import type { JobPipelineInfo } from '../../dashboard/useJobPipeline';
import { ScoreBandStrip } from '../pipelines/ScoreBandBar';
import { ScorecardChip, StageTypeBadge } from './stageVisuals';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** What a stage card says to a screen reader, in one line: its link text. */
function stageLabel(
  stage: BoardColumn,
  stages: BoardColumn[],
  cards: BoardCard[],
  left: BoardCard[],
  step: number,
  rule: StageRule | null,
): string {
  const stats = stageStats(cards);
  const round = interviewRound(stage, stages);
  const parts = [
    stage.name,
    round === null ? STAGE_TYPE_LABEL[stage.type] : `${STAGE_TYPE_LABEL[stage.type]} round ${round}`,
    `step ${step} of ${stages.length}`,
    plural(stage.count, 'candidate', 'candidates'),
  ];
  if (stats.needReview > 0) parts.push(`${stats.needReview} need review`);
  const leftText = leftProcessText(left);
  if (leftText) parts.push(leftText.replace(' · ', ', '));
  if (rule) parts.push(rule.spoken);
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
  left,
  step,
  rule,
  thresholds,
  to,
}: Readonly<{
  stage: BoardColumn;
  stages: BoardColumn[];
  cards: BoardCard[];
  /** Those rejected or withdrawn at this stage. */
  left: BoardCard[];
  step: number;
  rule: StageRule | null;
  thresholds: ApplicantThresholds | null;
  to: string;
}>) {
  const stats = stageStats(cards);
  const facts = [
    stats.needReview > 0 ? `${stats.needReview} need review` : null,
    stats.averageScore !== null ? `avg AI score ${stats.averageScore}` : null,
  ].filter(Boolean);
  const showBands = stage.type === 'SCREENING' && rule !== null && thresholds !== null;
  const leftText = leftProcessText(left);

  return (
    <Link
      to={to}
      aria-label={stageLabel(stage, stages, cards, left, step, rule)}
      data-testid={`stage-card-${stage.id}`}
      className="group relative flex h-full min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-solid border-slate-200 bg-surface p-4 pt-5 no-underline shadow-xs transition duration-(--tp-motion-base) hover:-translate-y-0.5 hover:border-primary-200 hover:shadow-sm focus-visible:shadow-focus focus-visible:outline-none motion-reduce:transition-none motion-reduce:hover:translate-y-0"
    >
      <span aria-hidden className={`absolute inset-x-0 top-0 h-1 ${STAGE_TONE[stage.type].accent}`} />
      <div>
        <StageTypeBadge stage={stage} stages={stages} />
      </div>
      <h3 className="m-0 mt-3 break-words text-body font-semibold text-slate-900">{stage.name}</h3>
      <p className="m-0 mt-2 flex items-baseline gap-1.5">
        <span className="text-display font-bold leading-none tabular-nums text-slate-900">{stage.count}</span>
        <span className="text-small text-slate-500">{stage.count === 1 ? 'candidate' : 'candidates'}</span>
      </p>
      <p className="m-0 mt-1.5 min-h-5 text-caption text-slate-500">
        {stage.count === 0 ? 'No candidates now' : facts.join(' · ')}
      </p>
      {leftText && (
        <p className="m-0 mt-1 inline-flex items-center gap-1 text-caption text-slate-500" data-testid="stage-left-count">
          <StopOutlined aria-hidden className="text-[11px] text-slate-400" />
          {leftText}
        </p>
      )}

      {rule && (
        <div className="mt-3 rounded-md bg-canvas px-2.5 py-2" data-testid="stage-rule">
          {rule.lines.map((line) => (
            <p key={line} className="m-0 text-caption font-medium tabular-nums text-slate-700">
              {line}
            </p>
          ))}
          {showBands && (
            <span className="mt-1.5 block">
              <ScoreBandStrip auto={thresholds.auto} manual={thresholds.manual} />
            </span>
          )}
        </div>
      )}
      {stage.type === 'INTERVIEW' && stage.scorecardDefined !== null && (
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
  );
}

/** The numbered stop on the line: in the stage's colour, its number drawn for the eye only. */
function FlowNode({ stage, step, last }: Readonly<{ stage: BoardColumn; step: number; last: boolean }>) {
  const tone = STAGE_TONE[stage.type];
  return (
    <div aria-hidden className="relative flex shrink-0 flex-col items-center md:mb-3 md:h-8 md:flex-row">
      <span
        className={`relative z-1 inline-flex size-8 shrink-0 items-center justify-center rounded-pill text-small font-semibold tabular-nums ring-4 ring-surface ${tone.soft} ${tone.text}`}
      >
        {step}
      </span>
      {/* Phones: the line runs down to the next stop; wider: across to it, over the gap. */}
      {!last && <span className="w-px flex-1 bg-slate-200 md:hidden" />}
      {!last && <span className="absolute top-1/2 -right-4 left-8 hidden h-px bg-slate-200 md:block" />}
    </div>
  );
}

/**
 * The job's own hiring pipeline, drawn as the template page draws it: every
 * stage in order as a numbered stop on one line, each with its candidates, who
 * stopped there, and what the stage asks of them — the screening thresholds, a
 * round's benchmark, whether a round has its scorecard. A stop opens that
 * stage's list.
 *
 * <p>Left to right from tablet width, scrolling sideways when the pipeline is
 * long; top to bottom on a phone. The number and line are drawn for the eye;
 * each card's link text says "step 2 of 5" and the rest in words.</p>
 */
export function PipelineFlow({
  stages,
  columns,
  left,
  thresholds,
  pipeline,
  linkTo,
}: Readonly<{
  stages: BoardColumn[];
  columns: Map<string, BoardCard[]>;
  /** Each stage's rejected and withdrawn candidates. */
  left: Map<string, BoardCard[]>;
  thresholds: ApplicantThresholds | null;
  /** The job's saved pipeline; null while it loads or when it can't be read. */
  pipeline: JobPipelineInfo | null;
  linkTo: (stageId: string) => string;
}>) {
  const allow = useCan();
  const saved: SavedStage[] | null = pipeline?.stages ?? null;
  const rounds = stages.filter((stage) => stage.type === 'INTERVIEW').length;
  const shape = `${plural(stages.length, 'stage', 'stages')} · ${plural(rounds, 'interview round', 'interview rounds')}`;
  const templateLink =
    pipeline?.templateId && allow('templates.view') ? `/dashboard/pipeline-templates/${pipeline.templateId}` : null;

  return (
    <section aria-labelledby="pipeline-stages-heading">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 items-start gap-3">
          <span
            aria-hidden
            className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-[16px] text-primary-700"
          >
            <NodeIndexOutlined />
          </span>
          <div className="min-w-0">
            <h2 id="pipeline-stages-heading" className="m-0 text-body font-semibold text-slate-900">
              {pipeline?.templateName ? (
                <>
                  <span className="sr-only">Hiring pipeline: </span>
                  {pipeline.templateName}
                </>
              ) : (
                'Hiring pipeline'
              )}
            </h2>
            <p className="m-0 mt-0.5 text-caption text-slate-500">
              {shape}
              {pipeline?.templateName ? ' · Saved for this job. Later template edits do not change it.' : ''}
            </p>
          </div>
        </div>
        {templateLink && (
          <Link
            to={templateLink}
            className="inline-flex items-center gap-1.5 whitespace-nowrap text-small font-medium text-primary-700 no-underline hover:text-primary-800"
          >
            View template
            <ExportOutlined aria-hidden className="text-[12px]" />
          </Link>
        )}
      </div>

      <ol
        className="m-0 flex list-none flex-col p-0 md:grid md:snap-x md:auto-cols-[minmax(11.5rem,1fr)] md:grid-flow-col md:gap-4 md:overflow-x-auto md:pb-2"
        data-testid="pipeline-flow"
      >
        {stages.map((stage, index) => {
          const step = index + 1;
          const last = index === stages.length - 1;
          const rule = stageRule(stage, { thresholds, benchmark: benchmarkFor(stage, saved) });
          return (
            <li key={stage.id} className="flex min-w-0 gap-3 md:snap-start md:flex-col md:gap-0">
              <FlowNode stage={stage} step={step} last={last} />
              <div className={`flex min-w-0 flex-1 ${last ? '' : 'pb-4 md:pb-0'}`}>
                <StageCard
                  stage={stage}
                  stages={stages}
                  cards={columns.get(stage.id) ?? []}
                  left={left.get(stage.id) ?? []}
                  step={step}
                  rule={rule}
                  thresholds={thresholds}
                  to={linkTo(stage.id)}
                />
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
