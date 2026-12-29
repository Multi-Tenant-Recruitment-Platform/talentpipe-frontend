import { CheckOutlined } from '@ant-design/icons';
import { Typography } from 'antd';
import { Alert } from '../components/ui/Alert';
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, apiErrorMessage } from '../api/client';
import { AuthShell } from '../components/AuthShell';
import { AuthHeading } from '../components/auth/AuthHeading';

type Status = 'verifying' | 'success' | 'error';

/**
 * Landing page for the link in a verification email (PB-001). Exchanges the
 * token from the query string for account activation, then sends the user on
 * to log in.
 *
 * <p>Works for both identities: the backend resolves whether the token belongs
 * to a company user or a candidate.</p>
 */
export function VerifyEmailPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [token] = useState(() => searchParams.get('token'));

  const [status, setStatus] = useState<Status>('verifying');
  const [message, setMessage] = useState('');
  // React 18 StrictMode mounts effects twice in development; the token is
  // single-use, so the second call would always report "already used".
  const attempted = useRef(false);

  useEffect(() => {
    if (attempted.current) {
      return;
    }
    attempted.current = true;

    if (!token) {
      setStatus('error');
      setMessage('This link is missing its verification token. Please use the link from your email.');
      return;
    }

    setSearchParams({}, { replace: true });

    api
      .post('/auth/verify-email', { token })
      .then(() => setStatus('success'))
      .catch((err: unknown) => {
        setStatus('error');
        setMessage(
          apiErrorMessage(err, 'We could not verify this link. It may have expired or already been used.'),
        );
      });
  }, [token]);

  return (
    <AuthShell>
      {status === 'verifying' && (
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
