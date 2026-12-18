import type { PipelineActions } from '../../dashboard/usePipelineActions';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';

/**
 * What the last action on the pipeline did, above whichever view is showing:
 * a move's result, a refusal because an interview round has no scorecard (with
 * the way to define one), and — once it is defined — the refused action again
 * in one step.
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
            {blocked.action === 'move'
              ? `${blocked.card.candidateName} is back where they were.`
              : `${blocked.card.candidateName} stays where they are for now.`}
            {!canDefineScorecard && ' Ask a company admin to define one.'}
          </span>
          {canDefineScorecard && (
            <span className="mt-2 block">
              <Button
                variant="primary"
                size="sm"
                onClick={() => actions.defineScorecard({ stageId: blocked.stageId, stageName: blocked.stageName })}
              >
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
            <Button size="sm" onClick={actions.retry}>
              {retryable.action === 'send'
                ? `Send ${retryable.card.candidateName} to interview now`
                : `Move ${retryable.card.candidateName} to ${retryable.stageName}`}
            </Button>
          </span>
        </Alert>
      )}
    </>
  );
}
