import { TrophyOutlined } from '@ant-design/icons';
import type { HireConfirmation } from '../../dashboard/usePipelineActions';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { moveTriggerId } from './moveTrigger';

/**
 * Asks before a move that marks someone hired, or undoes a hire. Both are
 * told to the candidate, and a hire closes the ways out of the process, so the
 * dialog says what follows and focus starts on the way back.
 */
export function HireDialog({
  confirming,
  blind,
  onConfirm,
  onCancel,
}: Readonly<{
  confirming: HireConfirmation | null;
  /** Names are hidden on this job until someone is hired. */
  blind: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}>) {
  if (!confirming) return null;
  const { card, stageName, change } = confirming;
  const shared = { open: true, fallbackFocusId: moveTriggerId(card.applicationId), onConfirm, onCancel };

  if (change === 'undo') {
    return (
      <ConfirmDialog
        {...shared}
        tone="warning"
        title={`Undo hiring ${card.candidateName}?`}
        description={
          <>
            They go back to <strong>{stageName}</strong> and their hire date is removed. They will see that they are no
            longer hired.
            {blind && ' Their name is hidden again.'}
          </>
        }
        confirmLabel="Undo hire"
        cancelLabel="Keep as hired"
      />
    );
  }
  return (
    <ConfirmDialog
      {...shared}
      tone="primary"
      icon={TrophyOutlined}
      title={`Mark ${card.candidateName} as hired?`}
      description={
        <>
          They will see that they are hired, dated today. After this they can&rsquo;t be rejected or withdraw. If it is a
          mistake, move them back to undo it.
          {blind && ' Their name and contact details will be shown to your team.'}
        </>
      }
      confirmLabel="Mark as hired"
    />
  );
}
