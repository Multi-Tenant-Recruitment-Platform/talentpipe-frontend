import {
  CheckCircleOutlined,
  CommentOutlined,
  FilterOutlined,
  InboxOutlined,
  TrophyOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import type { BoardColumn, PipelineStageType } from '../../api/types';
import { interviewRound, STAGE_TONE, STAGE_TYPE_LABEL } from '../../dashboard/pipelineBoard';
import type { IconComponent } from '../ui/icon';

/** One icon per kind of stage, so the kind reads without its colour. */
const STAGE_ICON: Record<PipelineStageType, IconComponent> = {
  POST_APPLICATION: InboxOutlined,
  SCREENING: FilterOutlined,
  INTERVIEW: CommentOutlined,
  ONBOARD: TrophyOutlined,
};

/** The stage's kind, in its colour, with its icon — and its round when the pipeline has several. */
export function StageTypeBadge({ stage, stages }: Readonly<{ stage: BoardColumn; stages: BoardColumn[] }>) {
  const tone = STAGE_TONE[stage.type];
  const Icon = STAGE_ICON[stage.type];
  const round = interviewRound(stage, stages);
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-pill px-2 py-0.5 text-caption font-semibold ${tone.soft} ${tone.text}`}
    >
      <Icon aria-hidden />
      <span>{STAGE_TYPE_LABEL[stage.type]}</span>
      {round !== null && <span>· Round {round}</span>}
    </span>
  );
}

/** The square icon tile that heads a stage. */
export function StageIconTile({ type, size = 'md' }: Readonly<{ type: PipelineStageType; size?: 'md' | 'lg' }>) {
  const tone = STAGE_TONE[type];
  const Icon = STAGE_ICON[type];
  return (
    <span
      aria-hidden
      className={`inline-flex shrink-0 items-center justify-center rounded-xl ${tone.soft} ${tone.text} ${
        size === 'lg' ? 'size-12 text-[22px]' : 'size-9 text-[16px]'
      }`}
    >
      <Icon />
    </span>
  );
}

/**
 * Whether an interview round has its scorecard. Nothing for other stages, or
 * when the server didn't say.
 */
export function ScorecardChip({ stage }: Readonly<{ stage: Pick<BoardColumn, 'type' | 'scorecardDefined'> }>) {
  if (stage.type !== 'INTERVIEW' || stage.scorecardDefined === null) return null;
  return stage.scorecardDefined ? (
    <span className="inline-flex items-center gap-1 rounded-pill bg-success-bg px-2 py-0.5 text-caption font-medium text-success-text">
      <CheckCircleOutlined aria-hidden />
      Scorecard ready
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-pill bg-warning-bg px-2 py-0.5 text-caption font-medium text-warning-text">
      <WarningOutlined aria-hidden />
      No scorecard
    </span>
  );
}
