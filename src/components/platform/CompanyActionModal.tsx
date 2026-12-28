import { Flex, Input, Modal, Typography } from 'antd';
import type { TextAreaRef } from 'antd/es/input/TextArea';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { PlatformCompany } from '../../api/types';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';

export type CompanyAction = 'suspend' | 'reactivate';

const COPY: Record<
  CompanyAction,
  { verb: string; title: string; description: string; label: string; placeholder: string; confirm: string; busy: string }
> = {
  suspend: {
    verb: 'suspend',
    title: 'Suspend company',
    description:
      'Staff of this company will be blocked immediately, including existing sessions, and its published jobs will be hidden from the public job board. No data is removed.',
    label: 'Reason for suspending',
    placeholder: 'e.g. Verify billing details',
    confirm: 'Suspend company',
    busy: 'Suspending company',
  },
  reactivate: {
    verb: 'reactivate',
    title: 'Reactivate company',
    description:
      'Staff will be able to sign in again and its published jobs will return to the public job board. All of its data is still here.',
    label: 'Reason for reactivating',
    placeholder: 'e.g. Billing resolved',
    confirm: 'Reactivate company',
    busy: 'Reactivating company',
  },
};

/**
 * Reason dialog for the platform owner's suspend/reactivate actions. Every
 * action must carry a reason because the server records it in the audit trail.
 * Failures stay inside the dialog so the typed reason is never lost.
 */
export function CompanyActionModal({
  open,
  company,
  action,
  busy = false,
  error = null,
  onClose,
  onConfirm,
}: Readonly<{
  open: boolean;
  company: PlatformCompany;
  action: CompanyAction;
  busy?: boolean;
  error?: string | null;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}>) {
  const copy = COPY[action];
  const [reason, setReason] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const reasonRef = useRef<TextAreaRef>(null);

  useEffect(() => {
    if (open) {
      setReason('');
      setLocalError(null);
    }
  }, [open, company.id, action]);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const cleaned = reason.trim();
    if (!cleaned) {
      setLocalError('Give a reason for this action.');
      reasonRef.current?.focus();
      return;
    }
    setLocalError(null);
    onConfirm(cleaned);
  }

  const shownError = localError ?? error;

  return (
    <Modal
      open={open}
      onCancel={() => !busy && onClose()}
      width={520}
      footer={null}
      keyboard={!busy}
      mask={{ closable: !busy }}
      closable={{ disabled: busy, 'aria-label': 'Close' }}
      destroyOnHidden
      afterOpenChange={(opened) => opened && reasonRef.current?.focus()}
      title={
        <div>
          <Typography.Title level={2} className="m-0 text-lead">
            {copy.title}
          </Typography.Title>
          <Typography.Text type="secondary" className="text-caption">
            {company.name} ({company.subdomain})
          </Typography.Text>
        </div>
      }
    >
      <form onSubmit={handleSubmit} noValidate>
        <Flex vertical gap={16} className="pt-2">
          <Typography.Paragraph className="m-0">{copy.description}</Typography.Paragraph>

          {shownError && <Alert tone="error">{shownError}</Alert>}

          <div>
            <label htmlFor="company-action-reason" className="font-medium">
              {copy.label} <span aria-hidden="true">*</span>
            </label>
            <Input.TextArea
              id="company-action-reason"
              ref={reasonRef}
              required
              disabled={busy}
              value={reason}
              onChange={(event) => {
                setReason(event.target.value);
                if (localError) {
                  setLocalError(null);
                }
              }}
              placeholder={copy.placeholder}
              maxLength={500}
              showCount
              rows={3}
              className="mt-1.5"
            />
          </div>

          <Flex justify="flex-end" gap={8}>
            <Button variant="secondary" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant={action === 'suspend' ? 'dangerSolid' : 'primary'}
              loading={busy}
              disabled={busy}
            >
              {busy ? copy.busy : copy.confirm}
            </Button>
          </Flex>
        </Flex>
      </form>
    </Modal>
  );
}
