import type { useSendToInterview } from '../../dashboard/useSendToInterview';
import { ConfirmDialog } from '../ui/ConfirmDialog';

/**
 * The confirmation before a manual-review applicant is sent to interview, in
 * the same words wherever the decision is made.
 */
export function SendToInterviewDialog({
  flow,
  fallbackFocusId,
}: Readonly<{
  flow: ReturnType<typeof useSendToInterview>;
  /** Where focus goes on close when the button that opened it is gone. */
  fallbackFocusId?: string;
}>) {
  return (
    <ConfirmDialog
      open={flow.target !== null}
      title="Send to the interview stage?"
      description={
        <>
          <strong>{flow.target?.name}</strong> moves out of manual review and on to interview. The candidate will see
          their application as shortlisted.
        </>
      }
      confirmLabel="Send to interview"
      busyLabel="Sending…"
      tone="primary"
      busy={flow.sending}
      error={flow.error}
      fallbackFocusId={fallbackFocusId}
      onConfirm={() => void flow.confirm()}
      onCancel={flow.cancel}
    />
  );
}
