import type { PipelineActions } from '../../dashboard/usePipelineActions';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';

/**
 * What the last action on the pipeline did, above whichever view is showing: a
 * move's result, a move refused because an interview round has no scorecard
 * (with the way to define one), and — once it is defined — that move again in
 * one step.
 */
export function PipelineNotices({
  actions,
  canDefineScorecard,
}: Readonly<{ actions: PipelineActions; canDefineScorecard: boolean }>) {
  const { notice, blocked, retryable } = actions;
  return (
    <>
      {/* A live region (status), so a keyboard user hears what a move did. */}
      {notice && (
        <Alert tone={notice.tone} role="status" className="mb-4" onDismiss={actions.dismissNotice}>
          {notice.text}
        </Alert>
      )}

      {blocked && (
        <Alert tone="warning" className="mb-4" onDismiss={actions.dismissBlocked}>
          <span className="block">
            <strong>{blocked.stageName}</strong> needs an interview scorecard before candidates can move into it.{' '}
            {blocked.card.candidateName} was not moved.
            {!canDefineScorecard && ' Ask someone who manages vacancies or schedules interviews to define one.'}
          </span>
          {canDefineScorecard && (
            <span className="mt-2 block">
              <Button variant="primary" size="sm" onClick={() => actions.defineScorecard(blocked.stageId)}>
                Define Interview Scorecard
              </Button>
            </span>
          )}
        </Alert>
      )}

      {retryable && (
        <Alert tone="success" className="mb-4" onDismiss={actions.dismissRetry}>
          <span className="block">
            Scorecard saved for <strong>{retryable.stageName}</strong>. Candidates can now move into it.
          </span>
          <span className="mt-2 block">
            <Button size="sm" onClick={actions.retryMove}>
              Move {retryable.card.candidateName} to {retryable.stageName}
            </Button>
          </span>
        </Alert>
      )}
    </>
  );
}
