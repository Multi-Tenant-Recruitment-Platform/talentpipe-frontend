import { LockOutlined, MailOutlined } from '@ant-design/icons';
import { Flex, Input, Typography } from 'antd';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { candidatesApi } from '../../api/candidates';
import { apiErrorMessage } from '../../api/client';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { useFocusTrap } from '../ui/useFocusTrap';

/**
 * Prompts a candidate for their new email and current password so the backend
 * can send a verification link before updating their login address.
 */
export function ChangeEmailModal({
  open,
  currentEmail,
  onClose,
  onRequested,
}: Readonly<{
  open: boolean;
  currentEmail: string;
  onClose: () => void;
  onRequested: (newEmail: string) => void;
}>) {
  const [newEmail, setNewEmail] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const dialogRef = useRef<HTMLDivElement>(null);
  const emailInputRef = useRef<HTMLInputElement | null>(null);

  useFocusTrap(dialogRef, open, { initialFocusRef: emailInputRef });

  useEffect(() => {
    if (!open) {
      setNewEmail('');
      setCurrentPassword('');
      setError(null);
      return;
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !submitting) {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, submitting, onClose]);

  if (!open) {
    return null;
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmedEmail = newEmail.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }
    if (trimmedEmail.toLowerCase() === currentEmail.trim().toLowerCase()) {
      setError('Enter a different email address from your current one.');
      return;
    }
    if (!currentPassword) {
      setError('Enter your current password to confirm this change.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await candidatesApi.requestEmailChange(trimmedEmail, currentPassword);
      onRequested(trimmedEmail);
      onClose();
    } catch (err) {
      setError(apiErrorMessage(err, "We couldn't start the email change. Check your password and try again."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-1000 flex items-center justify-center p-4">
      <div
        aria-hidden="true"
        onClick={() => !submitting && onClose()}
        className="absolute inset-0 bg-slate-900/50 backdrop-blur-[2px]"
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="change-email-title"
        aria-describedby="change-email-description"
        className="relative w-full max-w-md rounded-xl bg-surface p-6 shadow-xl"
      >
        <Typography.Title id="change-email-title" level={2} className="m-0 text-lead">
          Change email address
        </Typography.Title>
        <Typography.Paragraph id="change-email-description" type="secondary" className="mt-1.5 mb-4 text-small">
          We will send a confirmation link to your new address. Your email stays{' '}
          <strong className="font-medium text-slate-700">{currentEmail || 'unchanged'}</strong> until you verify it.
        </Typography.Paragraph>

        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
          <div>
            <label htmlFor="change-email-new" className="tp-profile-label">
              New email address
            </label>
            <Input
              ref={(node) => {
                emailInputRef.current = node?.input ?? null;
              }}
              id="change-email-new"
              type="email"
              autoComplete="email"
              spellCheck={false}
              disabled={submitting}
              prefix={<MailOutlined aria-hidden className="text-[16px] text-slate-400" />}
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="name@example.com"
            />
          </div>

          <div>
            <label htmlFor="change-email-password" className="tp-profile-label">
              Current password
            </label>
            <Input.Password
              id="change-email-password"
              autoComplete="current-password"
              disabled={submitting}
              prefix={<LockOutlined aria-hidden className="text-[16px] text-slate-400" />}
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />
          </div>

          {error && <Alert tone="error">{error}</Alert>}

          <Flex justify="flex-end" gap={12} className="mt-2">
            <Button type="button" variant="ghost" disabled={submitting} onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={submitting} disabled={submitting}>
              Send verification link
            </Button>
          </Flex>
        </form>
      </div>
    </div>
  );
}
