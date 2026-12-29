import { CheckOutlined } from '@ant-design/icons';
import { Typography } from 'antd';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { useOneShotTokenAction } from '../auth/useOneShotTokenAction';
import { AuthShell } from '../components/AuthShell';
import { AuthHeading } from '../components/auth/AuthHeading';
import { Alert } from '../components/ui/Alert';

const verifyEmailToken = (token: string) => api.post('/auth/verify-email', { token });

/**
 * Landing page for the link in a verification email (PB-001). Exchanges the
 * token from the query string for account activation, then sends the user on
 * to log in.
 */
export function VerifyEmailPage() {
  const { status, message } = useOneShotTokenAction(
    verifyEmailToken,
    'This link is missing its verification token. Please use the link from your email.',
    'We could not verify this link. It may have expired or already been used.',
  );

  return (
    <AuthShell>
      {status === 'pending' && (
        <AuthHeading title="Verifying your email…">This only takes a moment.</AuthHeading>
      )}

      {status === 'success' && (
        <>
          <span className="flex size-12 items-center justify-center rounded-full bg-success-bg text-success-text">
            <CheckOutlined aria-hidden className="text-[24px]" />
          </span>
          <AuthHeading title="Email verified" className="mt-4">
            Your account is active. You can sign in now.
          </AuthHeading>
          <Link to="/login" className="tp-cta-link mt-6">
            Continue to sign in
          </Link>
        </>
      )}

      {status === 'error' && (
        <>
          <AuthHeading title="We couldn't verify this link" />
          <div className="mt-4">
            <Alert tone="error">{message}</Alert>
          </div>
          <Typography.Paragraph type="secondary" className="mt-4 mb-0">
            Verification links expire after 24 hours and can only be used once. Request a fresh one
            from the sign-in page.
          </Typography.Paragraph>
          <Link to="/login" className="mt-6 inline-block font-semibold">
            Back to sign in
          </Link>
        </>
      )}
    </AuthShell>
  );
}
