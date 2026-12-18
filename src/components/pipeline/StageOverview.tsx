import { CommentOutlined, EyeOutlined, TeamOutlined, TrophyOutlined } from '@ant-design/icons';
import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { PipelineBoard } from '../../api/types';
import { boardSummary, cardsByStage, inactiveByStage, stageParams } from '../../dashboard/pipelineBoard';
import type { JobPipelineInfo } from '../../dashboard/useJobPipeline';
import { StatCard } from '../dashboard/StatCard';
import { PipelineFlow } from './PipelineFlow';

/**
 * The pipeline at a glance — the default view. Four figures across the job,
 * then the job's own pipeline as a flow of its stages, in order (see
 * {@link PipelineFlow}). A stage opens its candidate list, which also holds
 * the people rejected or withdrawn there.
 *
 * <p>Each stage is a real link (`?stage=`), so it is reached with Tab, opened
 * with Enter, opened in a new tab, and Back returns here.</p>
 */
export function StageOverview({
  board,
  pipeline,
}: Readonly<{ board: PipelineBoard; pipeline: JobPipelineInfo | null }>) {
  const [params] = useSearchParams();
  const columns = useMemo(() => cardsByStage(board), [board]);
  const left = useMemo(() => inactiveByStage(board), [board]);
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

      <PipelineFlow
        stages={board.stages}
        columns={columns}
        left={left}
        thresholds={board.thresholds ?? null}
        pipeline={pipeline}
        linkTo={linkTo}
      />
    </div>
  );
}
