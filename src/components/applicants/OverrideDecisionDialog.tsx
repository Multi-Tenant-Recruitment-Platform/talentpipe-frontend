import { Input, Modal, Radio } from 'antd';
import axios from 'axios';
import { useEffect, useState } from 'react';
import { applicantsApi } from '../../api/applicants';
import { apiErrorMessage } from '../../api/client';
import { apiErrorCode } from '../../api/errors';
import type { ApplicantReview, ReviewStatus } from '../../api/types';
import { overrideTargetsFor, REVIEW_STATUS, type OverrideTargetStatus } from '../../dashboard/applicants';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { FieldError } from '../ui/FieldError';

/**
 * Modal for overriding an automated decision (`AUTO_REJECTED` or `AUTO_ADVANCED`).
 * Requires a written reason (max 500 characters) and sends the optimistic-lock `version`.
 */
export function OverrideDecisionDialog({
  open,
  applicationId,
  candidateName,
  currentStatus,
  version,
  onSuccess,
  onStale,
  onCancel,
}: Readonly<{
  open: boolean;
  applicationId: string;
  candidateName: string;
  currentStatus: ReviewStatus;
  version: number;
  onSuccess: (updated: ApplicantReview) => void;
  onStale: () => void;
  onCancel: () => void;
}>) {
  const targets = overrideTargetsFor(currentStatus);
  const [target, setTarget] = useState<OverrideTargetStatus | null>(targets[0]?.value ?? null);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setTarget(targets[0]?.value ?? null);
      setReason('');
      setReasonError(null);
      setSubmitError(null);
      setStale(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, currentStatus, applicationId]);

  const handleConfirm = async () => {
    const trimmed = reason.trim();
    if (!trimmed) {
      setReasonError('Provide a reason for overriding this decision.');
      return;
    }
    if (!target) return;

    setReasonError(null);
    setSubmitError(null);
    setStale(false);
    setSubmitting(true);
    try {
      const updated = await applicantsApi.overrideDecision(applicationId, {
        targetStatus: target,
        version,
        reason: trimmed,
      });
      onSuccess(updated);
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.status === 409 && apiErrorCode(err) === 'CONCURRENT_UPDATE') {
        setStale(true);
        setSubmitError('Someone else updated this applicant after you opened it. Reload to see the latest version.');
      } else {
        setSubmitError(apiErrorMessage(err, 'Could not override this decision. Please try again.'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      title={`Override ${REVIEW_STATUS[currentStatus].label.toLowerCase()} decision`}
      onCancel={onCancel}
      footer={[
        <Button key="cancel" variant="ghost" disabled={submitting} onClick={onCancel}>
          Cancel
        </Button>,
        stale ? (
          <Button key="reload" variant="secondary" onClick={onStale}>
            Reload latest
          </Button>
        ) : (
          <Button
            key="confirm"
            variant="primary"
            loading={submitting}
            disabled={submitting || !target}
            onClick={() => void handleConfirm()}
          >
            Confirm override
          </Button>
        ),
      ]}
    >
      <p className="m-0 mb-4 text-small text-slate-600">
        Override the automatic <strong>{REVIEW_STATUS[currentStatus].label}</strong> decision for{' '}
        <strong>{candidateName}</strong>. This action is recorded in the application history.
      </p>

      <div className="mb-4">
        <span className="mb-2 block text-small font-medium text-slate-800">New decision</span>
        {targets.length === 1 ? (
          <p className="m-0 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-small font-medium text-slate-800">
            {targets[0].label}
          </p>
        ) : (
          <Radio.Group
            value={target}
            onChange={(e) => setTarget(e.target.value as OverrideTargetStatus)}
            className="flex flex-col gap-2"
          >
            {targets.map((option) => (
              <Radio key={option.value} value={option.value}>
                {option.label}
              </Radio>
            ))}
          </Radio.Group>
        )}
      </div>

      <div>
        <label htmlFor="override-reason" className="mb-1.5 block text-small font-medium text-slate-800">
          Reason <span className="text-error">*</span>
        </label>
        <Input.TextArea
          id="override-reason"
          rows={3}
          maxLength={500}
          showCount
          value={reason}
          placeholder="Explain why you are overriding the automated decision…"
          onChange={(e) => {
            setReason(e.target.value);
            if (reasonError) setReasonError(null);
          }}
        />
        {reasonError && <FieldError id="override-reason-error">{reasonError}</FieldError>}
      </div>

      {submitError && (
        <div className="mt-4">
          <Alert tone="error">{submitError}</Alert>
        </div>
      )}
    </Modal>
  );
}
